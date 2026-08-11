import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { MembershipService } from "../../common/services/membership.service";
import { assertTransition } from "../../common/state-machine";
import { PROJECT_TRANSITIONS, type ProjectStatus } from "./project-transitions";
import type { AuthContext } from "../../common/types/auth-context";
import type { AddProjectMemberInput, ChangeProjectStatusInput, CreateProjectInput, UpdateProjectInput } from "@nexusbuild/contracts";

const projectListInclude = {
  manager: { select: { id: true, firstName: true, lastName: true } },
  _count: { select: { members: true, tasks: true, phases: true } },
} satisfies Prisma.ProjectInclude;

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly membership: MembershipService,
  ) {}

  /** Global roles see every project; everyone else only projects they're a member of (or, for CLIENT, their own). */
  private buildWhere(user: AuthContext, extra?: Prisma.ProjectWhereInput): Prisma.ProjectWhereInput {
    const base: Prisma.ProjectWhereInput = { orgId: user.orgId, deletedAt: null, ...extra };
    if (user.isGlobalRole || user.can("project:read_all")) return base;
    if (user.roleKey === "CLIENT") return { ...base, clientUserId: user.sub };
    return { ...base, members: { some: { userId: user.sub, leftAt: null } } };
  }

  async list(user: AuthContext, params: { page: number; limit: number; q?: string; status?: string }) {
    const where = this.buildWhere(user, {
      ...(params.status ? { status: params.status as never } : {}),
      ...(params.q ? { OR: [{ name: { contains: params.q, mode: "insensitive" } }, { code: { contains: params.q, mode: "insensitive" } }] } : {}),
    });

    const [data, total] = await Promise.all([
      this.prisma.project.findMany({ where, include: projectListInclude, orderBy: { createdAt: "desc" }, skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.project.count({ where }),
    ]);
    return { data, meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  async get(user: AuthContext, id: string) {
    const project = await this.prisma.project.findFirst({
      where: this.buildWhere(user, { id }),
      include: { ...projectListInclude, members: { include: { user: { select: { id: true, firstName: true, lastName: true, email: true, avatarFileId: true } } } } },
    });
    if (!project) throw new NotFoundException({ code: "NOT_FOUND", message: "Project not found" });
    return project;
  }

  async create(user: AuthContext, input: CreateProjectInput) {
    const code = await this.nextCode(user.orgId);
    const project = await this.prisma.project.create({
      data: {
        orgId: user.orgId,
        code,
        name: input.name,
        description: input.description,
        priority: input.priority,
        projectType: input.projectType,
        location: input.location,
        city: input.city,
        startDate: input.startDate,
        endDate: input.endDate,
        budget: input.budget,
        currency: input.currency,
        managerId: input.managerId,
        clientName: input.clientName,
        clientContact: input.clientContact,
        clientEmail: input.clientEmail,
        tags: input.tags,
        status: "PLANNING",
        createdById: user.sub,
      },
      include: projectListInclude,
    });

    if (input.managerId) {
      await this.prisma.projectMember.create({ data: { projectId: project.id, userId: input.managerId, projectRole: "MANAGER" } });
      await this.membership.invalidate(input.managerId);
    }

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "Project", entityId: project.id, summary: `Created project ${project.code} — ${project.name}` });
    return project;
  }

  async update(user: AuthContext, id: string, input: UpdateProjectInput) {
    await this.assertVisible(user, id);
    const project = await this.prisma.project.update({ where: { id }, data: input, include: projectListInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Project", entityId: id, summary: `Updated project ${project.code}` });
    return project;
  }

  async changeStatus(user: AuthContext, id: string, input: ChangeProjectStatusInput) {
    const project = await this.assertVisible(user, id);
    const from = project.status as ProjectStatus;
    const to = input.status as ProjectStatus;
    assertTransition(PROJECT_TRANSITIONS, from, to);

    // Closing is admin-only regardless of project:change_status scoping (master_plan.md §3.1).
    if (to === "CLOSED" && !user.isGlobalRole) {
      throw new ForbiddenException({ code: "INSUFFICIENT_PERMISSIONS", message: "Only an admin can close a project" });
    }

    const updated = await this.prisma.project.update({
      where: { id },
      data: { status: to, ...(to === "COMPLETED" ? { actualEndDate: new Date() } : {}) },
      include: projectListInclude,
    });
    await this.audit.log({
      orgId: user.orgId,
      userId: user.sub,
      action: "STATUS_CHANGED",
      entityType: "Project",
      entityId: id,
      summary: `${updated.code} status ${from} → ${to}${input.reason ? ` (${input.reason})` : ""}`,
    });
    return updated;
  }

  async delete(user: AuthContext, id: string) {
    const project = await this.assertVisible(user, id);
    await this.prisma.project.update({ where: { id }, data: { deletedAt: new Date(), isArchived: true } });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "DELETE", entityType: "Project", entityId: id, summary: `Archived project ${project.code}` });
  }

  async stats(user: AuthContext, id: string) {
    const project = await this.assertVisible(user, id);
    const [taskCounts, phaseCounts, memberCount, overdueTasks] = await Promise.all([
      this.prisma.task.groupBy({ by: ["status"], where: { projectId: id, deletedAt: null }, _count: true }),
      this.prisma.phase.groupBy({ by: ["status"], where: { projectId: id, deletedAt: null }, _count: true }),
      this.prisma.projectMember.count({ where: { projectId: id, leftAt: null } }),
      this.prisma.task.count({ where: { projectId: id, deletedAt: null, dueDate: { lt: new Date() }, status: { notIn: ["COMPLETED", "CANCELLED"] } } }),
    ]);

    const actualCostAgg = await this.prisma.costEntry.aggregate({ where: { projectId: id }, _sum: { amount: true } });

    return {
      progressPct: project.progressPct,
      budget: project.budget,
      actualCost: actualCostAgg._sum.amount ?? 0,
      memberCount,
      overdueTasks,
      tasksByStatus: Object.fromEntries(taskCounts.map((t) => [t.status, t._count])),
      phasesByStatus: Object.fromEntries(phaseCounts.map((p) => [p.status, p._count])),
    };
  }

  // ---- Members ----

  async listMembers(user: AuthContext, projectId: string) {
    await this.assertVisible(user, projectId);
    return this.prisma.projectMember.findMany({
      where: { projectId, leftAt: null },
      include: { user: { select: { id: true, firstName: true, lastName: true, email: true, avatarFileId: true } } },
    });
  }

  async addMember(user: AuthContext, projectId: string, input: AddProjectMemberInput) {
    await this.assertVisible(user, projectId);
    const member = await this.prisma.projectMember.upsert({
      where: { projectId_userId: { projectId, userId: input.userId } },
      update: { projectRole: input.projectRole, allocationPct: input.allocationPct, leftAt: null },
      create: { projectId, userId: input.userId, projectRole: input.projectRole, allocationPct: input.allocationPct },
      include: { user: { select: { id: true, firstName: true, lastName: true, email: true } } },
    });
    await this.membership.invalidate(input.userId);
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Project", entityId: projectId, summary: `Added ${member.user.firstName} ${member.user.lastName} to project as ${input.projectRole}` });
    return member;
  }

  async removeMember(user: AuthContext, projectId: string, userId: string) {
    await this.assertVisible(user, projectId);
    await this.prisma.projectMember.update({ where: { projectId_userId: { projectId, userId } }, data: { leftAt: new Date() } });
    await this.membership.invalidate(userId);
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Project", entityId: projectId, summary: "Removed a project member" });
  }

  private async assertVisible(user: AuthContext, id: string) {
    const project = await this.prisma.project.findFirst({ where: this.buildWhere(user, { id }) });
    if (!project) throw new NotFoundException({ code: "NOT_FOUND", message: "Project not found" });
    return project;
  }

  private async nextCode(orgId: string): Promise<string> {
    const year = new Date().getFullYear();
    const prefix = `PRJ-${year}-`;
    const count = await this.prisma.project.count({ where: { orgId, code: { startsWith: prefix } } });
    return `${prefix}${String(count + 1).padStart(3, "0")}`;
  }
}
