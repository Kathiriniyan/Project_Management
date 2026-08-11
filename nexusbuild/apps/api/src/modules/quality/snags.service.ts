import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { CodeService } from "../../common/services/code.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { assertTransition, type TransitionMap } from "../../common/state-machine";
import { AuditService } from "../audit/audit.service";
import { NotificationsService } from "../notifications/notifications.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { AssignSnagInput, ChangeSnagStatusInput, CreateSnagInput, UpdateSnagInput } from "@nexusbuild/contracts";

type SnagStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "VERIFIED" | "REOPENED" | "CLOSED";

/** A snag is only CLOSED after someone other than the fixer has VERIFIED it. */
const SNAG_TRANSITIONS: TransitionMap<SnagStatus> = {
  OPEN: { IN_PROGRESS: { perm: "snag:resolve" }, RESOLVED: { perm: "snag:resolve" } },
  IN_PROGRESS: { RESOLVED: { perm: "snag:resolve" }, OPEN: { perm: "snag:assign" } },
  RESOLVED: { VERIFIED: { perm: "snag:verify" }, REOPENED: { perm: "snag:verify" } },
  VERIFIED: { CLOSED: { perm: "snag:verify" }, REOPENED: { perm: "snag:verify" } },
  REOPENED: { IN_PROGRESS: { perm: "snag:resolve" }, RESOLVED: { perm: "snag:resolve" } },
  CLOSED: {},
};

const snagInclude = {
  assignedTo: { select: { id: true, firstName: true, lastName: true, avatarFileId: true } },
  inspection: { select: { id: true, code: true, title: true } },
  project: { select: { id: true, name: true, code: true } },
} satisfies Prisma.SnagInclude;

@Injectable()
export class SnagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: CodeService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(user: AuthContext, params: { page: number; limit: number; projectId?: string; status?: string; severity?: string; assignedToMe?: boolean }) {
    const scope = await this.access.projectFilter(user);
    const where: Prisma.SnagWhereInput = {
      project: { orgId: user.orgId },
      ...scope,
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.status ? { status: params.status as never } : {}),
      ...(params.severity ? { severity: params.severity as never } : {}),
      ...(params.assignedToMe ? { assignedToId: user.sub } : {}),
      // LABOUR only ever sees snags handed to them.
      ...(user.roleKey === "LABOUR" ? { assignedToId: user.sub } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.snag.findMany({ where, include: snagInclude, orderBy: [{ severity: "desc" }, { createdAt: "desc" }], skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.snag.count({ where }),
    ]);
    return { data, meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  async get(user: AuthContext, id: string) {
    const snag = await this.prisma.snag.findFirst({ where: { id, project: { orgId: user.orgId } }, include: snagInclude });
    if (!snag) throw new NotFoundException({ code: "NOT_FOUND", message: "Snag not found" });
    await this.access.assertMember(user, snag.projectId);
    return snag;
  }

  async create(user: AuthContext, projectId: string, input: CreateSnagInput) {
    await this.access.requireProject(user, projectId);
    const code = await this.codes.nextForProject(user.orgId, projectId, "SNG");

    const snag = await this.prisma.snag.create({ data: { projectId, code, ...input }, include: snagInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "Snag", entityId: snag.id, summary: `Raised snag ${code} — ${snag.title}` });

    if (snag.assignedToId) await this.notifyAssignee(user, snag.id, snag.assignedToId, `${code} — ${snag.title}`);
    return snag;
  }

  async update(user: AuthContext, id: string, input: UpdateSnagInput) {
    const snag = await this.get(user, id);
    const updated = await this.prisma.snag.update({ where: { id }, data: input, include: snagInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Snag", entityId: id, summary: `Updated snag ${snag.code}` });
    return updated;
  }

  async assign(user: AuthContext, id: string, input: AssignSnagInput) {
    const snag = await this.get(user, id);
    const updated = await this.prisma.snag.update({ where: { id }, data: { assignedToId: input.assignedToId, dueDate: input.dueDate }, include: snagInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Snag", entityId: id, summary: `Assigned snag ${snag.code}` });
    await this.notifyAssignee(user, id, input.assignedToId, `${snag.code} — ${snag.title}`);
    return updated;
  }

  async changeStatus(user: AuthContext, id: string, input: ChangeSnagStatusInput) {
    const snag = await this.get(user, id);
    assertTransition(SNAG_TRANSITIONS, snag.status as SnagStatus, input.status as SnagStatus);

    const data: Prisma.SnagUpdateInput = { status: input.status };
    if (input.status === "RESOLVED") data.resolvedAt = new Date();
    if (input.status === "VERIFIED") data.verifiedAt = new Date();
    if (input.status === "REOPENED") {
      data.resolvedAt = null;
      data.verifiedAt = null;
    }

    const updated = await this.prisma.snag.update({ where: { id }, data, include: snagInclude });
    await this.audit.log({
      orgId: user.orgId,
      userId: user.sub,
      action: "STATUS_CHANGED",
      entityType: "Snag",
      entityId: id,
      summary: `${snag.code} ${snag.status} → ${input.status}${input.note ? ` (${input.note})` : ""}`,
    });
    return updated;
  }

  async summary(user: AuthContext, projectId: string) {
    await this.access.requireProject(user, projectId);
    const grouped = await this.prisma.snag.groupBy({ by: ["status", "severity"], where: { projectId }, _count: true });
    return grouped.map((row) => ({ status: row.status, severity: row.severity, count: row._count }));
  }

  private async notifyAssignee(user: AuthContext, snagId: string, assigneeId: string, body: string) {
    if (assigneeId === user.sub) return;
    await this.notifications.dispatch({
      orgId: user.orgId,
      type: "SNAG_ASSIGNED",
      recipients: [assigneeId],
      title: "Snag assigned to you",
      body,
      entityType: "Snag",
      entityId: snagId,
      actionUrl: `/snags/${snagId}`,
    });
  }
}
