import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { CodeService } from "../../common/services/code.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { AuditService } from "../audit/audit.service";
import { NotificationsService } from "../notifications/notifications.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { CreateIncidentInput, UpdateIncidentInput } from "@nexusbuild/contracts";

@Injectable()
export class IncidentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: CodeService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(user: AuthContext, params: { page: number; limit: number; projectId?: string; severity?: string; openOnly?: boolean }) {
    const scope = await this.access.projectFilter(user);
    const where: Prisma.SafetyIncidentWhereInput = {
      project: { orgId: user.orgId },
      ...scope,
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.severity ? { severity: params.severity as never } : {}),
      ...(params.openOnly ? { closedAt: null } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.safetyIncident.findMany({ where, include: { project: { select: { id: true, name: true, code: true } } }, orderBy: { occurredAt: "desc" }, skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.safetyIncident.count({ where }),
    ]);
    return { data, meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  async get(user: AuthContext, id: string) {
    const incident = await this.prisma.safetyIncident.findFirst({ where: { id, project: { orgId: user.orgId } }, include: { project: { select: { id: true, name: true, code: true } } } });
    if (!incident) throw new NotFoundException({ code: "NOT_FOUND", message: "Incident not found" });
    await this.access.assertMember(user, incident.projectId);
    return incident;
  }

  /** Anything above a near miss pages the project managers and every admin immediately. */
  async create(user: AuthContext, projectId: string, input: CreateIncidentInput) {
    await this.access.requireProject(user, projectId);
    const code = await this.codes.nextForProject(user.orgId, projectId, "INC");

    const incident = await this.prisma.safetyIncident.create({
      data: {
        projectId,
        code,
        occurredAt: input.occurredAt,
        location: input.location,
        severity: input.severity,
        description: input.description,
        personsInvolved: input.personsInvolved as Prisma.InputJsonValue,
        immediateAction: input.immediateAction,
        reportedById: user.sub,
      },
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "SafetyIncident", entityId: incident.id, summary: `Reported ${input.severity} incident ${code}` });

    const [managers, admins] = await Promise.all([
      this.prisma.projectMember.findMany({ where: { projectId, leftAt: null, projectRole: "MANAGER" }, select: { userId: true } }),
      input.severity === "NEAR_MISS"
        ? Promise.resolve([])
        : this.prisma.user.findMany({ where: { orgId: user.orgId, status: "ACTIVE", role: { key: { in: ["ADMIN", "SUPER_ADMIN"] } } }, select: { id: true } }),
    ]);

    await this.notifications.dispatch({
      orgId: user.orgId,
      type: "INCIDENT_REPORTED",
      recipients: [...managers.map((m) => m.userId), ...admins.map((a) => a.id)].filter((id) => id !== user.sub),
      title: `Safety incident — ${input.severity.replace(/_/g, " ").toLowerCase()}`,
      body: `${code}: ${input.description.slice(0, 140)}`,
      entityType: "SafetyIncident",
      entityId: incident.id,
      actionUrl: `/incidents/${incident.id}`,
      priority: input.severity === "FATAL" || input.severity === "MAJOR" ? "URGENT" : "HIGH",
    });
    return incident;
  }

  async update(user: AuthContext, id: string, input: UpdateIncidentInput) {
    const incident = await this.get(user, id);
    const { close, ...rest } = input;

    const updated = await this.prisma.safetyIncident.update({
      where: { id },
      data: { ...rest, ...(close ? { closedAt: new Date() } : {}) },
    });
    await this.audit.log({
      orgId: user.orgId,
      userId: user.sub,
      action: close ? "STATUS_CHANGED" : "UPDATE",
      entityType: "SafetyIncident",
      entityId: id,
      summary: close ? `Closed incident ${incident.code}` : `Updated incident ${incident.code}`,
    });
    return updated;
  }

  async stats(user: AuthContext, projectId: string) {
    await this.access.requireProject(user, projectId);
    const grouped = await this.prisma.safetyIncident.groupBy({ by: ["severity"], where: { projectId }, _count: true });
    const open = await this.prisma.safetyIncident.count({ where: { projectId, closedAt: null } });
    return { bySeverity: grouped.map((g) => ({ severity: g.severity, count: g._count })), open };
  }
}
