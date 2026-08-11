import { BadRequestException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { AuditService } from "../audit/audit.service";
import { toCsv } from "../materials/csv";
import type { AuthContext } from "../../common/types/auth-context";
import type { ReportKey, ReportTable } from "@nexusbuild/contracts";

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
  ) {}

  async build(user: AuthContext, key: ReportKey, params: { projectId?: string; from?: Date; to?: Date }): Promise<ReportTable> {
    switch (key) {
      case "project-cost":
        return this.projectCost(user, params);
      case "procurement-spend":
        return this.procurementSpend(user, params);
      case "labour-utilisation":
        return this.labourUtilisation(user, params);
      case "vendor-performance":
        return this.vendorPerformance(user);
      default:
        throw new BadRequestException({ code: "VALIDATION_ERROR", message: `Unknown report "${key}"` });
    }
  }

  /** CSV is the export format the whole product supports; XLSX/PDF are not wired (see README). */
  async export(user: AuthContext, key: ReportKey, params: { projectId?: string; from?: Date; to?: Date }): Promise<{ filename: string; csv: string }> {
    const table = await this.build(user, key, params);
    const columns = table.columns.map((c) => c.key);
    const csv = toCsv(columns, table.rows);

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "EXPORT", entityType: "Report", summary: `Exported "${table.title}" (${table.rows.length} rows)` });
    return { filename: `${key}-${new Date().toISOString().slice(0, 10)}.csv`, csv };
  }

  // ─── Individual reports ─────────────────────────────────────────────────

  private async projectCost(user: AuthContext, params: { projectId?: string; from?: Date; to?: Date }): Promise<ReportTable> {
    const scope = await this.access.projectFilter(user);
    const projects = await this.prisma.project.findMany({
      where: { orgId: user.orgId, deletedAt: null, ...(params.projectId ? { id: params.projectId } : {}), ...(scope.projectId ? { id: scope.projectId } : {}) },
      select: { id: true, code: true, name: true, budget: true, currency: true, status: true, progressPct: true },
      orderBy: { code: "asc" },
    });

    const rows = [];
    let budgetTotal = new Prisma.Decimal(0);
    let actualTotal = new Prisma.Decimal(0);

    for (const project of projects) {
      const costs = await this.prisma.costEntry.aggregate({
        where: { projectId: project.id, ...(params.from || params.to ? { incurredOn: { ...(params.from ? { gte: params.from } : {}), ...(params.to ? { lte: params.to } : {}) } } : {}) },
        _sum: { amount: true },
      });
      const actual = costs._sum.amount ?? new Prisma.Decimal(0);
      const variance = project.budget.sub(actual);

      budgetTotal = budgetTotal.add(project.budget);
      actualTotal = actualTotal.add(actual);

      rows.push({
        code: project.code,
        name: project.name,
        status: project.status,
        progressPct: Number(project.progressPct),
        budget: project.budget.toFixed(2),
        actual: actual.toFixed(2),
        variance: variance.toFixed(2),
        variancePct: project.budget.isZero() ? 0 : Number(variance.div(project.budget).mul(100).toFixed(2)),
      });
    }

    return {
      key: "project-cost",
      title: "Project cost",
      columns: [
        { key: "code", label: "Code" },
        { key: "name", label: "Project" },
        { key: "status", label: "Status" },
        { key: "progressPct", label: "Progress %", align: "right" },
        { key: "budget", label: "Budget", align: "right" },
        { key: "actual", label: "Actual", align: "right" },
        { key: "variance", label: "Variance", align: "right" },
        { key: "variancePct", label: "Variance %", align: "right" },
      ],
      rows,
      totals: { name: `${rows.length} projects`, budget: budgetTotal.toFixed(2), actual: actualTotal.toFixed(2), variance: budgetTotal.sub(actualTotal).toFixed(2) },
    };
  }

  private async procurementSpend(user: AuthContext, params: { projectId?: string; from?: Date; to?: Date }): Promise<ReportTable> {
    const scope = await this.access.projectFilter(user);
    const orders = await this.prisma.purchaseOrder.findMany({
      where: {
        orgId: user.orgId,
        status: { not: "CANCELLED" },
        ...scope,
        ...(params.projectId ? { projectId: params.projectId } : {}),
        ...(params.from || params.to ? { issuedAt: { ...(params.from ? { gte: params.from } : {}), ...(params.to ? { lte: params.to } : {}) } } : {}),
      },
      include: { vendor: { select: { code: true, companyName: true } } },
    });

    const byVendor = new Map<string, { vendorCode: string; vendorName: string; orders: number; spend: Prisma.Decimal }>();
    for (const po of orders) {
      const entry = byVendor.get(po.vendorId) ?? { vendorCode: po.vendor.code, vendorName: po.vendor.companyName, orders: 0, spend: new Prisma.Decimal(0) };
      entry.orders += 1;
      entry.spend = entry.spend.add(po.totalAmount);
      byVendor.set(po.vendorId, entry);
    }

    const total = orders.reduce((sum, po) => sum.add(po.totalAmount), new Prisma.Decimal(0));
    const rows = [...byVendor.values()]
      .sort((a, b) => Number(b.spend) - Number(a.spend))
      .map((v) => ({
        vendorCode: v.vendorCode,
        vendorName: v.vendorName,
        orders: v.orders,
        spend: v.spend.toFixed(2),
        sharePct: total.isZero() ? 0 : Number(v.spend.div(total).mul(100).toFixed(2)),
      }));

    return {
      key: "procurement-spend",
      title: "Procurement spend by vendor",
      columns: [
        { key: "vendorCode", label: "Code" },
        { key: "vendorName", label: "Vendor" },
        { key: "orders", label: "Orders", align: "right" },
        { key: "spend", label: "Spend", align: "right" },
        { key: "sharePct", label: "Share %", align: "right" },
      ],
      rows,
      totals: { vendorName: `${rows.length} vendors`, orders: orders.length, spend: total.toFixed(2) },
    };
  }

  private async labourUtilisation(user: AuthContext, params: { projectId?: string; from?: Date; to?: Date }): Promise<ReportTable> {
    const ids = await this.access.visibleProjectIds(user);
    const dateFilter = params.from || params.to ? { ...(params.from ? { gte: params.from } : {}), ...(params.to ? { lte: params.to } : {}) } : undefined;

    const logs = await this.prisma.timeLog.findMany({
      where: {
        ...(params.projectId ? { projectId: params.projectId } : ids === null ? {} : { projectId: { in: ids } }),
        ...(dateFilter ? { date: dateFilter } : {}),
      },
      include: { user: { select: { id: true, firstName: true, lastName: true, employeeCode: true, dailyWageRate: true } } },
    });

    const byUser = new Map<string, { name: string; employeeCode: string | null; hours: Prisma.Decimal; approved: Prisma.Decimal; rate: Prisma.Decimal | null }>();
    for (const log of logs) {
      const entry =
        byUser.get(log.userId) ??
        { name: `${log.user.firstName} ${log.user.lastName}`, employeeCode: log.user.employeeCode, hours: new Prisma.Decimal(0), approved: new Prisma.Decimal(0), rate: log.user.dailyWageRate };
      entry.hours = entry.hours.add(log.hours);
      if (log.isApproved) entry.approved = entry.approved.add(log.hours);
      byUser.set(log.userId, entry);
    }

    const rows = [...byUser.values()]
      .sort((a, b) => Number(b.hours) - Number(a.hours))
      .map((u) => ({
        employeeCode: u.employeeCode,
        name: u.name,
        hours: u.hours.toFixed(2),
        approvedHours: u.approved.toFixed(2),
        approvalRatePct: u.hours.isZero() ? 0 : Number(u.approved.div(u.hours).mul(100).toFixed(1)),
        labourCost: u.rate ? u.rate.div(8).mul(u.approved).toFixed(2) : null,
      }));

    return {
      key: "labour-utilisation",
      title: "Labour utilisation",
      columns: [
        { key: "employeeCode", label: "Employee" },
        { key: "name", label: "Name" },
        { key: "hours", label: "Hours logged", align: "right" },
        { key: "approvedHours", label: "Approved", align: "right" },
        { key: "approvalRatePct", label: "Approved %", align: "right" },
        { key: "labourCost", label: "Labour cost", align: "right" },
      ],
      rows,
      totals: { name: `${rows.length} workers`, hours: logs.reduce((s, l) => s.add(l.hours), new Prisma.Decimal(0)).toFixed(2) },
    };
  }

  private async vendorPerformance(user: AuthContext): Promise<ReportTable> {
    const vendors = await this.prisma.vendor.findMany({
      where: { orgId: user.orgId, deletedAt: null },
      select: {
        id: true,
        code: true,
        companyName: true,
        status: true,
        rating: true,
        ratingCount: true,
        onTimeDeliveryPct: true,
        _count: { select: { purchaseOrders: true, quotations: true } },
      },
      orderBy: { companyName: "asc" },
    });

    const rows = vendors.map((v) => ({
      code: v.code,
      vendorName: v.companyName,
      status: v.status,
      rating: v.rating ? Number(v.rating).toFixed(2) : null,
      ratingCount: v.ratingCount,
      onTimeDeliveryPct: v.onTimeDeliveryPct ? Number(v.onTimeDeliveryPct).toFixed(1) : null,
      orders: v._count.purchaseOrders,
      quotations: v._count.quotations,
    }));

    return {
      key: "vendor-performance",
      title: "Vendor performance",
      columns: [
        { key: "code", label: "Code" },
        { key: "vendorName", label: "Vendor" },
        { key: "status", label: "Status" },
        { key: "rating", label: "Rating", align: "right" },
        { key: "ratingCount", label: "Ratings", align: "right" },
        { key: "onTimeDeliveryPct", label: "On time %", align: "right" },
        { key: "orders", label: "POs", align: "right" },
        { key: "quotations", label: "Quotes", align: "right" },
      ],
      rows,
      totals: { vendorName: `${rows.length} vendors` },
    };
  }
}
