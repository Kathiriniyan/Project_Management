import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { ApprovalsService } from "../approvals/approvals.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { DashboardChartSeries, DashboardSummary, DashboardTile } from "@nexusbuild/contracts";

/**
 * One endpoint, seven shapes (07-ROADMAP-BACKLOG.md 12.7).
 *
 * Every role gets the same envelope — tiles, charts, activity — so the
 * frontend renders one component tree rather than seven dashboards. What
 * differs is which tiles are computed, and every query is scoped to what the
 * caller may see, so a supervisor's "active projects" count is their own.
 */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly approvals: ApprovalsService,
  ) {}

  async summary(user: AuthContext): Promise<DashboardSummary> {
    const projectIds = await this.access.visibleProjectIds(user);
    const projectScope = projectIds === null ? {} : { projectId: { in: projectIds } };
    const projectFilter = projectIds === null ? {} : { id: { in: projectIds } };

    const tiles: DashboardTile[] = [];
    const charts: DashboardChartSeries[] = [];

    // ── Labour: their own work, nothing else ──
    if (user.roleKey === "LABOUR") {
      const [openTasks, dueToday, openSnags] = await Promise.all([
        this.prisma.task.count({ where: { deletedAt: null, assignees: { some: { userId: user.sub } }, status: { notIn: ["COMPLETED", "CANCELLED"] } } }),
        this.prisma.task.count({ where: { deletedAt: null, assignees: { some: { userId: user.sub } }, dueDate: { lte: endOfToday() }, status: { notIn: ["COMPLETED", "CANCELLED"] } } }),
        this.prisma.snag.count({ where: { assignedToId: user.sub, status: { in: ["OPEN", "IN_PROGRESS", "REOPENED"] } } }),
      ]);

      tiles.push(
        { key: "my-tasks", label: "My open tasks", value: String(openTasks), href: "/my-tasks" },
        { key: "due-today", label: "Due today", value: String(dueToday), tone: dueToday > 0 ? "warning" : "default", href: "/my-tasks" },
        { key: "my-snags", label: "Snags assigned to me", value: String(openSnags), tone: openSnags > 0 ? "warning" : "default", href: "/snags?mine=true" },
      );
      return { roleKey: user.roleKey, tiles, charts, activity: await this.activity(user) };
    }

    // ── Everyone else: portfolio header ──
    const [activeProjects, budgetAgg, projectsByStatus] = await Promise.all([
      this.prisma.project.count({ where: { orgId: user.orgId, deletedAt: null, status: "IN_PROGRESS", ...projectFilter } }),
      this.prisma.project.aggregate({ where: { orgId: user.orgId, deletedAt: null, ...projectFilter }, _sum: { budget: true } }),
      this.prisma.project.groupBy({ by: ["status"], where: { orgId: user.orgId, deletedAt: null, ...projectFilter }, _count: true }),
    ]);

    tiles.push(
      { key: "active-projects", label: "Active projects", value: String(activeProjects), href: "/projects" },
      { key: "total-budget", label: "Portfolio budget", value: (budgetAgg._sum.budget ?? new Prisma.Decimal(0)).toFixed(2), hint: "Sum of project budgets" },
    );

    charts.push({
      key: "projects-by-status",
      label: "Projects by status",
      points: projectsByStatus.map((row) => ({ label: row.status.replace(/_/g, " "), value: row._count })),
    });

    // ── Task health, for anyone who works tasks ──
    if (user.can("task:read")) {
      const [openTasks, overdueTasks, tasksByStatus] = await Promise.all([
        this.prisma.task.count({ where: { deletedAt: null, project: { orgId: user.orgId }, ...projectScope, status: { notIn: ["COMPLETED", "CANCELLED"] } } }),
        this.prisma.task.count({ where: { deletedAt: null, project: { orgId: user.orgId }, ...projectScope, dueDate: { lt: new Date() }, status: { notIn: ["COMPLETED", "CANCELLED"] } } }),
        this.prisma.task.groupBy({ by: ["status"], where: { deletedAt: null, project: { orgId: user.orgId }, ...projectScope }, _count: true }),
      ]);

      tiles.push(
        { key: "open-tasks", label: "Open tasks", value: String(openTasks), href: "/tasks" },
        { key: "overdue-tasks", label: "Overdue tasks", value: String(overdueTasks), tone: overdueTasks > 0 ? "danger" : "positive", href: "/tasks" },
      );
      charts.push({ key: "tasks-by-status", label: "Task status", points: tasksByStatus.map((r) => ({ label: r.status.replace(/_/g, " "), value: r._count })) });
    }

    // ── Procurement pipeline ──
    if (user.can("material_request:read")) {
      const [pendingRequests, requestsByStatus] = await Promise.all([
        this.prisma.materialRequest.count({ where: { orgId: user.orgId, deletedAt: null, ...projectScope, status: "PENDING_APPROVAL" } }),
        this.prisma.materialRequest.groupBy({ by: ["status"], where: { orgId: user.orgId, deletedAt: null, ...projectScope }, _count: true }),
      ]);

      tiles.push({ key: "pending-requests", label: "Requests awaiting approval", value: String(pendingRequests), tone: pendingRequests > 0 ? "warning" : "default", href: "/material-requests?status=PENDING_APPROVAL" });
      charts.push({ key: "material-pipeline", label: "Material pipeline", points: requestsByStatus.map((r) => ({ label: r.status.replace(/_/g, " "), value: r._count })) });
    }

    if (user.can("material_request:approve")) {
      const mine = await this.approvals.pendingCountForUser(user);
      tiles.push({ key: "my-approvals", label: "Waiting on me", value: String(mine), tone: mine > 0 ? "warning" : "positive", href: "/my-approvals" });
    }

    if (user.can("purchase_order:create")) {
      const [openOrders, spendAgg] = await Promise.all([
        this.prisma.purchaseOrder.count({ where: { orgId: user.orgId, ...projectScope, status: { in: ["ISSUED", "ACKNOWLEDGED", "PARTIALLY_RECEIVED"] } } }),
        this.prisma.purchaseOrder.aggregate({ where: { orgId: user.orgId, ...projectScope, status: { not: "CANCELLED" } }, _sum: { totalAmount: true } }),
      ]);
      tiles.push(
        { key: "open-pos", label: "Open purchase orders", value: String(openOrders), href: "/purchase-orders" },
        { key: "committed-spend", label: "Committed spend", value: (spendAgg._sum.totalAmount ?? new Prisma.Decimal(0)).toFixed(2) },
      );
    }

    if (user.can("quotation:read")) {
      const awaitingQuotes = await this.prisma.rfq.count({ where: { orgId: user.orgId, ...projectScope, status: "SENT" } });
      tiles.push({ key: "open-rfqs", label: "RFQs out to market", value: String(awaitingQuotes), href: "/rfqs" });
    }

    // ── Finance ──
    if (user.can("invoice:read")) {
      const overdue = await this.prisma.invoice.aggregate({
        where: { orgId: user.orgId, ...projectScope, status: { in: ["OVERDUE", "PARTIALLY_PAID", "SENT"] }, dueDate: { lt: new Date() } },
        _sum: { totalAmount: true, paidAmount: true },
        _count: true,
      });
      const outstanding = (overdue._sum.totalAmount ?? new Prisma.Decimal(0)).sub(overdue._sum.paidAmount ?? new Prisma.Decimal(0));
      tiles.push({ key: "overdue-invoices", label: "Overdue invoices", value: String(overdue._count), hint: outstanding.toFixed(2), tone: overdue._count > 0 ? "danger" : "positive", href: "/invoices?overdue=true" });
    }

    // ── Quality & safety ──
    if (user.can("snag:read")) {
      const openSnags = await this.prisma.snag.count({ where: { project: { orgId: user.orgId }, ...projectScope, status: { in: ["OPEN", "IN_PROGRESS", "REOPENED"] } } });
      tiles.push({ key: "open-snags", label: "Open snags", value: String(openSnags), tone: openSnags > 0 ? "warning" : "positive", href: "/snags" });
    }
    if (user.can("incident:read")) {
      const openIncidents = await this.prisma.safetyIncident.count({ where: { project: { orgId: user.orgId }, ...projectScope, closedAt: null } });
      tiles.push({ key: "open-incidents", label: "Open safety incidents", value: String(openIncidents), tone: openIncidents > 0 ? "danger" : "positive", href: "/incidents" });
    }

    // ── Admin ──
    if (user.can("user:read") && user.isGlobalRole) {
      const activeUsers = await this.prisma.user.count({ where: { orgId: user.orgId, status: "ACTIVE", deletedAt: null } });
      tiles.push({ key: "active-users", label: "Active users", value: String(activeUsers), href: "/users" });
    }

    return { roleKey: user.roleKey, tiles, charts, activity: await this.activity(user) };
  }

  /** The "Recent activity" feed — audit rows, narrowed to what the caller may see. */
  private async activity(user: AuthContext) {
    const rows = await this.prisma.auditLog.findMany({
      where: { orgId: user.orgId, ...(user.isGlobalRole ? {} : { userId: { not: null } }) },
      include: { user: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: "desc" },
      take: 60,
    });

    // Audit rows carry no projectId, so entity-level scoping isn't possible
    // here — non-global roles see only entity types their permissions cover.
    const visibleTypes = new Set(
      [
        user.can("project:read") ? ["Project", "Phase", "Milestone"] : [],
        user.can("task:read") ? ["Task"] : [],
        user.can("material_request:read") ? ["MaterialRequest"] : [],
        user.can("vendor:read") ? ["Vendor", "Material"] : [],
        user.can("purchase_order:create") ? ["PurchaseOrder", "GoodsReceipt", "Quotation", "Rfq"] : [],
        user.can("invoice:read") ? ["Invoice"] : [],
        user.can("snag:read") ? ["Snag", "Inspection"] : [],
        user.can("incident:read") ? ["SafetyIncident"] : [],
        user.isGlobalRole ? ["User", "Role", "Organisation"] : [],
      ].flat(),
    );

    return rows
      .filter((row) => user.isGlobalRole || visibleTypes.has(row.entityType))
      .slice(0, 20)
      .map((row) => ({
        id: row.id,
        summary: row.summary,
        actor: row.user ? `${row.user.firstName} ${row.user.lastName}` : null,
        entityType: row.entityType,
        createdAt: row.createdAt.toISOString(),
      }));
  }
}

function endOfToday(): Date {
  const date = new Date();
  date.setHours(23, 59, 59, 999);
  return date;
}
