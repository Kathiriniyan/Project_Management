import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { RecalcService } from "../../infra/recalc/recalc.service";
import { MembershipService } from "../../common/services/membership.service";
import { AuditService } from "../audit/audit.service";
import { NotificationsService } from "../notifications/notifications.service";
import { assertTransition } from "../../common/state-machine";
import { TASK_TRANSITIONS, type TaskStatus } from "./task-transitions";
import type { AuthContext } from "../../common/types/auth-context";
import type { AssignTaskInput, CreateCommentInput, CreateDependencyInput, CreateTaskInput, UpdateTaskInput } from "@nexusbuild/contracts";

const taskInclude = {
  assignees: { include: { user: { select: { id: true, firstName: true, lastName: true, avatarFileId: true } } } },
  creator: { select: { id: true, firstName: true, lastName: true } },
  _count: { select: { subtasks: true, comments: true, files: true } },
} satisfies Prisma.TaskInclude;

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recalc: RecalcService,
    private readonly membership: MembershipService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  private async projectIdsForUser(user: AuthContext): Promise<string[] | null> {
    if (user.isGlobalRole) return null; // null = no restriction
    const memberships = await this.membership.getForUser(user.sub);
    return memberships.map((m) => m.projectId);
  }

  /** LABOUR only ever sees tasks assigned to them — task:read is filtered to assignees.some({ userId }). */
  private async buildWhere(user: AuthContext, extra?: Prisma.TaskWhereInput): Promise<Prisma.TaskWhereInput> {
    const base: Prisma.TaskWhereInput = { deletedAt: null, project: { orgId: user.orgId }, ...extra };
    if (user.roleKey === "LABOUR") {
      return { ...base, assignees: { some: { userId: user.sub } } };
    }
    const projectIds = await this.projectIdsForUser(user);
    if (projectIds === null) return base;
    return { ...base, projectId: { in: projectIds } };
  }

  async list(user: AuthContext, params: { page: number; limit: number; projectId?: string; status?: string; assignedToMe?: boolean }) {
    const where = await this.buildWhere(user, {
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.status ? { status: params.status as never } : {}),
      ...(params.assignedToMe ? { assignees: { some: { userId: user.sub } } } : {}),
    });

    const [data, total] = await Promise.all([
      this.prisma.task.findMany({ where, include: taskInclude, orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }], skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.task.count({ where }),
    ]);
    return { data, meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  async board(user: AuthContext, projectId: string) {
    const where = await this.buildWhere(user, { projectId });
    const tasks = await this.prisma.task.findMany({ where, include: taskInclude, orderBy: { createdAt: "asc" } });
    const columns: Record<string, typeof tasks> = {};
    for (const status of ["BACKLOG", "PENDING", "IN_PROGRESS", "BLOCKED", "IN_REVIEW", "COMPLETED", "CANCELLED"]) columns[status] = [];
    for (const task of tasks) columns[task.status]?.push(task);
    return columns;
  }

  async myTasks(user: AuthContext) {
    return this.prisma.task.findMany({
      where: { deletedAt: null, assignees: { some: { userId: user.sub } }, status: { notIn: ["COMPLETED", "CANCELLED"] } },
      include: { ...taskInclude, project: { select: { id: true, name: true, code: true } } },
      orderBy: { dueDate: "asc" },
    });
  }

  async get(user: AuthContext, id: string) {
    const where = await this.buildWhere(user, { id });
    const task = await this.prisma.task.findFirst({
      where,
      include: { ...taskInclude, subtasks: true, dependsOn: { include: { dependsOn: { select: { id: true, title: true, status: true } } } } },
    });
    if (!task) throw new NotFoundException({ code: "NOT_FOUND", message: "Task not found" });
    return task;
  }

  async create(user: AuthContext, projectId: string, input: CreateTaskInput) {
    const code = await this.nextCode(projectId);
    const task = await this.prisma.task.create({
      data: {
        projectId,
        phaseId: input.phaseId,
        parentTaskId: input.parentTaskId,
        code,
        title: input.title,
        description: input.description,
        priority: input.priority,
        startDate: input.startDate,
        dueDate: input.dueDate,
        estimatedHours: input.estimatedHours,
        location: input.location,
        weight: input.weight,
        createdById: user.sub,
        assignees: { createMany: { data: input.assigneeIds.map((userId, i) => ({ userId, isPrimary: i === 0 })) } },
      },
      include: taskInclude,
    });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "Task", entityId: task.id, summary: `Created task ${task.code} — ${task.title}` });
    if (input.phaseId) await this.recalc.recalculatePhase(input.phaseId);
    if (input.assigneeIds.length > 0) {
      await this.notifications.dispatch({
        orgId: user.orgId,
        type: "TASK_ASSIGNED",
        recipients: input.assigneeIds,
        title: "New task assigned",
        body: `${task.title} (${task.code})`,
        entityType: "Task",
        entityId: task.id,
        actionUrl: `/projects/${projectId}/tasks/${task.id}`,
      });
    }
    return task;
  }

  async update(user: AuthContext, id: string, input: UpdateTaskInput) {
    const existing = await this.get(user, id);
    const task = await this.prisma.task.update({ where: { id }, data: input, include: taskInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Task", entityId: id, summary: `Updated task ${task.code}` });
    if (input.weight !== undefined && existing.phaseId) await this.recalc.recalculatePhase(existing.phaseId);
    return task;
  }

  async delete(user: AuthContext, id: string) {
    const task = await this.get(user, id);
    await this.prisma.task.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "DELETE", entityType: "Task", entityId: id, summary: `Deleted task ${task.code}` });
    if (task.phaseId) await this.recalc.recalculatePhase(task.phaseId);
  }

  async changeStatus(user: AuthContext, id: string, status: TaskStatus, note?: string) {
    const task = await this.get(user, id);
    assertTransition(TASK_TRANSITIONS, task.status as TaskStatus, status);

    const data: Prisma.TaskUpdateInput = { status };
    if (status === "COMPLETED") {
      data.progressPct = 100;
      data.completedAt = new Date();
    }
    if (status === "BLOCKED" && note) data.blockedReason = note;

    const updated = await this.prisma.task.update({ where: { id }, data, include: taskInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "Task", entityId: id, summary: `${updated.code} status ${task.status} → ${status}${note ? ` (${note})` : ""}` });
    if (task.phaseId) await this.recalc.recalculatePhase(task.phaseId);
    else await this.recalc.recalculateProject(task.projectId);
    return updated;
  }

  /** LABOUR may only update progress on tasks assigned to them — enforced by buildWhere() in get(). */
  async updateProgress(user: AuthContext, id: string, progressPct: number) {
    const task = await this.get(user, id);
    if (user.roleKey === "LABOUR" && !task.assignees.some((a) => a.userId === user.sub)) {
      throw new ForbiddenException({ code: "INSUFFICIENT_PERMISSIONS", message: "You can only update progress on your own tasks" });
    }
    const updated = await this.prisma.task.update({ where: { id }, data: { progressPct, ...(progressPct >= 100 ? { status: "COMPLETED", completedAt: new Date() } : {}) }, include: taskInclude });
    if (task.phaseId) await this.recalc.recalculatePhase(task.phaseId);
    else await this.recalc.recalculateProject(task.projectId);
    return updated;
  }

  async setAssignees(user: AuthContext, id: string, input: AssignTaskInput) {
    const task = await this.get(user, id);
    await this.prisma.$transaction([
      this.prisma.taskAssignee.deleteMany({ where: { taskId: id } }),
      this.prisma.taskAssignee.createMany({ data: input.userIds.map((userId, i) => ({ taskId: id, userId, isPrimary: i === 0 })) }),
    ]);
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Task", entityId: id, summary: "Reassigned task" });
    await this.notifications.dispatch({
      orgId: user.orgId,
      type: "TASK_ASSIGNED",
      recipients: input.userIds,
      title: "Task assigned to you",
      body: `${task.title} (${task.code})`,
      entityType: "Task",
      entityId: id,
      actionUrl: `/projects/${task.projectId}/tasks/${id}`,
    });
    return this.get(user, id);
  }

  async removeAssignee(user: AuthContext, id: string, userId: string) {
    await this.get(user, id);
    await this.prisma.taskAssignee.delete({ where: { taskId_userId: { taskId: id, userId } } });
  }

  async addDependency(user: AuthContext, id: string, input: CreateDependencyInput) {
    await this.get(user, id);
    if (id === input.dependsOnId) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "A task cannot depend on itself" });

    if (await this.wouldCreateCycle(id, input.dependsOnId)) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "This dependency would create a cycle" });
    }

    return this.prisma.taskDependency.create({ data: { taskId: id, dependsOnId: input.dependsOnId, type: input.type, lagDays: input.lagDays } });
  }

  /** BFS from the proposed predecessor's own predecessors — if `taskId` appears, adding the edge would close a loop. */
  private async wouldCreateCycle(taskId: string, dependsOnId: string): Promise<boolean> {
    const visited = new Set<string>();
    let frontier = [dependsOnId];
    while (frontier.length > 0) {
      if (frontier.includes(taskId)) return true;
      const deps = await this.prisma.taskDependency.findMany({ where: { taskId: { in: frontier } }, select: { dependsOnId: true } });
      frontier = deps.map((d) => d.dependsOnId).filter((d) => !visited.has(d));
      frontier.forEach((f) => visited.add(f));
      if (frontier.length === 0) break;
    }
    return false;
  }

  // ---- Comments ----

  async listComments(user: AuthContext, taskId: string) {
    await this.get(user, taskId);
    return this.prisma.comment.findMany({
      where: { taskId, deletedAt: null },
      include: { author: { select: { id: true, firstName: true, lastName: true, avatarFileId: true } } },
      orderBy: { createdAt: "asc" },
    });
  }

  async addComment(user: AuthContext, taskId: string, input: CreateCommentInput) {
    const task = await this.get(user, taskId);
    const comment = await this.prisma.comment.create({
      data: {
        orgId: user.orgId,
        authorId: user.sub,
        body: input.body,
        entityType: "Task",
        entityId: taskId,
        taskId,
        projectId: task.projectId,
        parentId: input.parentId,
        mentions: input.mentionedUserIds.length ? { createMany: { data: input.mentionedUserIds.map((mentionedUserId) => ({ mentionedUserId })) } } : undefined,
      },
      include: { author: { select: { id: true, firstName: true, lastName: true, avatarFileId: true } } },
    });
    return comment;
  }

  private async nextCode(projectId: string): Promise<string> {
    const count = await this.prisma.task.count({ where: { projectId } });
    return `TSK-${String(count + 1).padStart(5, "0")}`;
  }
}
