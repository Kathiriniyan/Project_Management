import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import { Job } from "bullmq";
import { REMINDERS_QUEUE } from "../queue/queue.module";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationsService } from "../../modules/notifications/notifications.service";
import { VendorsService } from "../../modules/vendors/vendors.service";
import { QuotationsService } from "../../modules/quotations/quotations.service";
import { InvoicesService } from "../../modules/finance/invoices.service";
import { DocumentsService } from "../../modules/documents/documents.service";

@Processor(REMINDERS_QUEUE)
export class RemindersProcessor extends WorkerHost {
  private readonly logger = new Logger(RemindersProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly vendors: VendorsService,
    private readonly quotations: QuotationsService,
    private readonly invoices: InvoicesService,
    private readonly documents: DocumentsService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    switch (job.name) {
      case "task-due-soon":
        return this.taskDueSoon();
      case "task-overdue":
        return this.taskOverdue();
      case "daily-digest":
        return this.dailyDigest();
      case "nightly-maintenance":
        return this.nightlyMaintenance();
      default:
        this.logger.warn(`Unknown reminder job "${job.name}"`);
    }
  }

  private async taskDueSoon() {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const tasks = await this.prisma.task.findMany({
      where: { deletedAt: null, status: { notIn: ["COMPLETED", "CANCELLED"] }, dueDate: { gte: new Date(), lte: tomorrow } },
      include: { assignees: true, project: { select: { id: true, orgId: true } } },
    });
    for (const task of tasks) {
      await this.notifications.dispatch({
        orgId: task.project.orgId,
        type: "TASK_DUE_SOON",
        recipients: task.assignees.map((a) => a.userId),
        title: "Task due soon",
        body: `${task.title} (${task.code}) is due within 24 hours`,
        entityType: "Task",
        entityId: task.id,
        actionUrl: `/projects/${task.project.id}/tasks/${task.id}`,
        priority: "HIGH",
      });
    }
  }

  private async taskOverdue() {
    const tasks = await this.prisma.task.findMany({
      where: { deletedAt: null, status: { notIn: ["COMPLETED", "CANCELLED"] }, dueDate: { lt: new Date() } },
      include: { assignees: true, project: { select: { id: true, orgId: true } } },
    });
    for (const task of tasks) {
      await this.notifications.dispatch({
        orgId: task.project.orgId,
        type: "TASK_OVERDUE",
        recipients: task.assignees.map((a) => a.userId),
        title: "Task overdue",
        body: `${task.title} (${task.code}) is overdue`,
        entityType: "Task",
        entityId: task.id,
        actionUrl: `/projects/${task.project.id}/tasks/${task.id}`,
        priority: "URGENT",
      });
    }
  }

  /**
   * 18:00 digest for project managers: what moved today on their projects and
   * what is still sitting on their desk. One notification per manager rather
   * than one per event — the point of a digest is that it replaces the noise.
   */
  private async dailyDigest() {
    const since = new Date();
    since.setHours(0, 0, 0, 0);

    const managers = await this.prisma.projectMember.findMany({
      where: { leftAt: null, projectRole: "MANAGER" },
      select: { userId: true, projectId: true, user: { select: { orgId: true, roleId: true } } },
    });

    const byUser = new Map<string, { orgId: string; roleId: string; projectIds: string[] }>();
    for (const manager of managers) {
      const entry = byUser.get(manager.userId) ?? { orgId: manager.user.orgId, roleId: manager.user.roleId, projectIds: [] };
      entry.projectIds.push(manager.projectId);
      byUser.set(manager.userId, entry);
    }

    for (const [userId, { orgId, roleId, projectIds }] of byUser) {
      const [tasksCompleted, newRequests, pendingApprovals, openSnags, reportsFiled] = await Promise.all([
        this.prisma.task.count({ where: { projectId: { in: projectIds }, status: "COMPLETED", completedAt: { gte: since } } }),
        this.prisma.materialRequest.count({ where: { projectId: { in: projectIds }, submittedAt: { gte: since } } }),
        this.prisma.approval.count({ where: { status: "PENDING", approverRoleId: roleId, request: { projectId: { in: projectIds }, status: "PENDING_APPROVAL" } } }),
        this.prisma.snag.count({ where: { projectId: { in: projectIds }, status: { in: ["OPEN", "IN_PROGRESS", "REOPENED"] } } }),
        this.prisma.dailyReport.count({ where: { projectId: { in: projectIds }, createdAt: { gte: since } } }),
      ]);

      const lines = [
        `${tasksCompleted} task(s) completed today`,
        `${reportsFiled} daily report(s) filed`,
        `${newRequests} new material request(s)`,
        `${pendingApprovals} approval(s) awaiting you`,
        `${openSnags} open snag(s)`,
      ];

      await this.notifications.dispatch({
        orgId,
        type: "DAILY_DIGEST",
        recipients: [userId],
        title: "Your daily site digest",
        body: lines.join(" · "),
        actionUrl: "/dashboard",
      });
    }

    this.logger.log(`Daily digest sent to ${byUser.size} project manager(s)`);
  }

  /**
   * The 02:00 housekeeping pass. Each sweep is independent, so one failing
   * organisation can't stop the others from being processed.
   */
  private async nightlyMaintenance() {
    const orgs = await this.prisma.organisation.findMany({ select: { id: true, name: true } });

    for (const org of orgs) {
      for (const [label, run] of [
        ["vendor performance", () => this.vendors.refreshAllPerformance(org.id)],
        ["expired quotations", () => this.quotations.expireStale(org.id)],
        ["overdue invoices", () => this.invoices.flagOverdue(org.id)],
        ["expiring documents", () => this.documents.notifyExpiring(org.id)],
      ] as const) {
        try {
          const count = await run();
          this.logger.log(`[${org.name}] ${label}: ${count}`);
        } catch (error) {
          this.logger.error(`[${org.name}] ${label} sweep failed: ${(error as Error).message}`);
        }
      }
    }
  }
}
