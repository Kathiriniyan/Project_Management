import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { AuditService } from "../audit/audit.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { BudgetLineInput, BudgetVsActualReport, CreateBudgetInput, ReviseBudgetInput } from "@nexusbuild/contracts";

const budgetInclude = {
  lines: { include: { phase: { select: { id: true, name: true } } }, orderBy: { description: "asc" } },
} satisfies Prisma.BudgetInclude;

@Injectable()
export class BudgetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthContext, projectId: string) {
    await this.access.requireProject(user, projectId);
    return this.prisma.budget.findMany({ where: { projectId }, include: budgetInclude, orderBy: { version: "desc" } });
  }

  async active(user: AuthContext, projectId: string) {
    await this.access.requireProject(user, projectId);
    const budget = await this.prisma.budget.findFirst({ where: { projectId, isActive: true }, include: budgetInclude });
    if (!budget) throw new NotFoundException({ code: "NOT_FOUND", message: "This project has no budget yet" });
    return budget;
  }

  async create(user: AuthContext, projectId: string, input: CreateBudgetInput) {
    await this.access.requireProject(user, projectId);
    const existing = await this.prisma.budget.findFirst({ where: { projectId }, orderBy: { version: "desc" } });
    if (existing?.isActive) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "This project already has an active budget — revise it instead" });
    }

    const lines = input.lines.map(costLine);
    const budget = await this.prisma.budget.create({
      data: {
        projectId,
        name: input.name,
        version: (existing?.version ?? 0) + 1,
        isActive: true,
        totalAmount: lines.reduce((sum, l) => sum.add(l.amount), new Prisma.Decimal(0)),
        lines: { createMany: { data: lines } },
      },
      include: budgetInclude,
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "Budget", entityId: budget.id, summary: `Created budget "${budget.name}" v${budget.version}` });
    return budget;
  }

  /**
   * Budgets are versioned rather than edited: the current version is
   * deactivated and a new one is written, so a variation dispute can always be
   * settled against what was approved at the time.
   */
  async revise(user: AuthContext, projectId: string, input: ReviseBudgetInput) {
    await this.access.requireProject(user, projectId);
    const current = await this.prisma.budget.findFirst({ where: { projectId }, orderBy: { version: "desc" } });
    if (!current) throw new NotFoundException({ code: "NOT_FOUND", message: "This project has no budget to revise" });

    const lines = input.lines.map(costLine);
    const budget = await this.prisma.$transaction(async (tx) => {
      await tx.budget.updateMany({ where: { projectId, isActive: true }, data: { isActive: false } });
      return tx.budget.create({
        data: {
          projectId,
          name: input.name ?? current.name,
          version: current.version + 1,
          isActive: true,
          totalAmount: lines.reduce((sum, l) => sum.add(l.amount), new Prisma.Decimal(0)),
          lines: { createMany: { data: lines } },
        },
        include: budgetInclude,
      });
    });

    await this.audit.log({
      orgId: user.orgId,
      userId: user.sub,
      action: "UPDATE",
      entityType: "Budget",
      entityId: budget.id,
      summary: `Revised budget to v${budget.version}`,
      before: { version: current.version, totalAmount: current.totalAmount.toFixed(2) },
      after: { version: budget.version, totalAmount: budget.totalAmount.toFixed(2) },
    });
    return budget;
  }

  async approve(user: AuthContext, budgetId: string) {
    const budget = await this.prisma.budget.findUnique({ where: { id: budgetId } });
    if (!budget) throw new NotFoundException({ code: "NOT_FOUND", message: "Budget not found" });
    await this.access.requireProject(user, budget.projectId);

    const updated = await this.prisma.budget.update({ where: { id: budgetId }, data: { approvedAt: new Date() }, include: budgetInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "Budget", entityId: budgetId, summary: `Approved budget v${budget.version}` });
    return updated;
  }

  /**
   * Budget vs actual, split by phase, plus the cumulative S-curve the finance
   * dashboard draws. Actuals come from CostEntry — which POs and approved time
   * logs write into — so this never double-counts a committed order.
   */
  async budgetVsActual(user: AuthContext, projectId: string): Promise<BudgetVsActualReport> {
    const project = await this.access.requireProject(user, projectId);

    const [budget, costs, phases] = await Promise.all([
      this.prisma.budget.findFirst({ where: { projectId, isActive: true }, include: { lines: true } }),
      this.prisma.costEntry.findMany({ where: { projectId }, orderBy: { incurredOn: "asc" } }),
      this.prisma.phase.findMany({ where: { projectId, deletedAt: null }, select: { id: true, name: true }, orderBy: { sequence: "asc" } }),
    ]);

    const budgetByPhase = new Map<string | null, Prisma.Decimal>();
    for (const line of budget?.lines ?? []) {
      const key = line.phaseId;
      budgetByPhase.set(key, (budgetByPhase.get(key) ?? new Prisma.Decimal(0)).add(line.amount));
    }

    const actualByPhase = new Map<string | null, Prisma.Decimal>();
    for (const cost of costs) {
      const key = cost.phaseId;
      actualByPhase.set(key, (actualByPhase.get(key) ?? new Prisma.Decimal(0)).add(cost.amount));
    }

    const phaseNames = new Map(phases.map((p) => [p.id as string | null, p.name]));
    phaseNames.set(null, "Unallocated");

    const keys = new Set<string | null>([...budgetByPhase.keys(), ...actualByPhase.keys()]);
    const lines = [...keys].map((key) => {
      const budgeted = budgetByPhase.get(key) ?? new Prisma.Decimal(0);
      const actual = actualByPhase.get(key) ?? new Prisma.Decimal(0);
      const variance = budgeted.sub(actual);
      return {
        phaseId: key,
        phaseName: phaseNames.get(key) ?? "Unknown phase",
        budgeted: budgeted.toFixed(2),
        actual: actual.toFixed(2),
        variance: variance.toFixed(2),
        variancePct: budgeted.isZero() ? 0 : Number(variance.div(budgeted).mul(100).toFixed(2)),
      };
    });

    const budgetTotal = budget?.totalAmount ?? new Prisma.Decimal(0);
    const actualTotal = costs.reduce((sum, c) => sum.add(c.amount), new Prisma.Decimal(0));

    return {
      projectId,
      currency: project.currency,
      budgetTotal: budgetTotal.toFixed(2),
      actualTotal: actualTotal.toFixed(2),
      variance: budgetTotal.sub(actualTotal).toFixed(2),
      lines: lines.sort((a, b) => a.phaseName.localeCompare(b.phaseName)),
      sCurve: buildSCurve(costs, budgetTotal),
    };
  }
}

function costLine(line: BudgetLineInput) {
  const quantity = new Prisma.Decimal(line.quantity);
  const rate = new Prisma.Decimal(line.rate);
  return {
    phaseId: line.phaseId ?? null,
    itemCode: line.itemCode ?? null,
    description: line.description,
    category: line.category ?? null,
    quantity,
    unit: line.unit as never,
    rate,
    amount: quantity.mul(rate),
  };
}

/**
 * Planned spend is straight-lined across the months that have actual activity —
 * without a baseline schedule there is nothing better to curve against, and a
 * straight line still makes over/under-spend legible.
 */
function buildSCurve(costs: Array<{ incurredOn: Date; amount: Prisma.Decimal }>, budgetTotal: Prisma.Decimal) {
  if (costs.length === 0) return [];

  const byMonth = new Map<string, Prisma.Decimal>();
  for (const cost of costs) {
    const month = cost.incurredOn.toISOString().slice(0, 7);
    byMonth.set(month, (byMonth.get(month) ?? new Prisma.Decimal(0)).add(cost.amount));
  }

  const months = [...byMonth.keys()].sort();
  const plannedPerMonth = months.length > 0 ? budgetTotal.div(months.length) : new Prisma.Decimal(0);

  let actualCumulative = new Prisma.Decimal(0);
  let plannedCumulative = new Prisma.Decimal(0);

  return months.map((month) => {
    actualCumulative = actualCumulative.add(byMonth.get(month)!);
    plannedCumulative = plannedCumulative.add(plannedPerMonth);
    return { month, plannedCumulative: plannedCumulative.toFixed(2), actualCumulative: actualCumulative.toFixed(2) };
  });
}
