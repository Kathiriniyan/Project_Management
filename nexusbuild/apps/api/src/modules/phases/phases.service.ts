import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { RecalcService } from "../../infra/recalc/recalc.service";
import { AuditService } from "../audit/audit.service";
import { MembershipService } from "../../common/services/membership.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { CreatePhaseInput, ReorderPhasesInput, UpdatePhaseInput } from "@nexusbuild/contracts";

@Injectable()
export class PhasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recalc: RecalcService,
    private readonly audit: AuditService,
    private readonly membership: MembershipService,
  ) {}

  list(projectId: string) {
    return this.prisma.phase.findMany({ where: { projectId, deletedAt: null }, orderBy: { sequence: "asc" } });
  }

  async get(id: string) {
    const phase = await this.prisma.phase.findFirst({ where: { id, deletedAt: null } });
    if (!phase) throw new NotFoundException({ code: "NOT_FOUND", message: "Phase not found" });
    return phase;
  }

  /**
   * The `/phases/:id` routes take a bare phase id, not a projectId param,
   * so ProjectScopeGuard can't resolve membership from the request alone
   * — verify it here instead, against the phase's actual project.
   */
  async getScoped(user: AuthContext, id: string) {
    const phase = await this.get(id);
    if (!user.isGlobalRole) {
      const memberships = await this.membership.getForUser(user.sub);
      if (!memberships.some((m) => m.projectId === phase.projectId)) {
        throw new ForbiddenException({ code: "NOT_A_PROJECT_MEMBER", message: "You are not a member of this project" });
      }
    }
    return phase;
  }

  async create(user: AuthContext, projectId: string, input: CreatePhaseInput) {
    const maxSeq = await this.prisma.phase.aggregate({ where: { projectId }, _max: { sequence: true } });
    const phase = await this.prisma.phase.create({
      data: { projectId, sequence: (maxSeq._max.sequence ?? 0) + 1, name: input.name, description: input.description, startDate: input.startDate, endDate: input.endDate, estimatedCost: input.estimatedCost, weight: input.weight },
    });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "Phase", entityId: phase.id, summary: `Created phase ${phase.name}` });
    await this.recalc.recalculateProject(projectId);
    return phase;
  }

  async update(user: AuthContext, id: string, input: UpdatePhaseInput) {
    const existing = await this.getScoped(user, id);
    const phase = await this.prisma.phase.update({ where: { id }, data: input });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Phase", entityId: id, summary: `Updated phase ${phase.name}` });
    if (input.weight !== undefined || input.status !== undefined) await this.recalc.recalculateProject(existing.projectId);
    return phase;
  }

  async delete(user: AuthContext, id: string) {
    const phase = await this.getScoped(user, id);
    await this.prisma.phase.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "DELETE", entityType: "Phase", entityId: id, summary: `Deleted phase ${phase.name}` });
    await this.recalc.recalculateProject(phase.projectId);
  }

  async reorder(user: AuthContext, projectId: string, input: ReorderPhasesInput) {
    await this.prisma.$transaction(
      input.orderedIds.map((id, index) => this.prisma.phase.update({ where: { id }, data: { sequence: index + 1 } })),
    );
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Project", entityId: projectId, summary: "Reordered phases" });
    return this.list(projectId);
  }

  /**
   * The phase's bill of quantities — the active budget's lines for this phase.
   *
   * Budgets are versioned, so filtering by phase alone would return the lines
   * of every superseded revision alongside the current one and double-count the
   * total.
   */
  async boq(user: AuthContext, phaseId: string) {
    const phase = await this.getScoped(user, phaseId);
    const budget = await this.prisma.budget.findFirst({ where: { projectId: phase.projectId, isActive: true }, select: { id: true, version: true } });
    if (!budget) return { phaseId, phaseName: phase.name, budgetId: null, version: null, lines: [], total: "0.00" };

    const lines = await this.prisma.budgetLine.findMany({ where: { phaseId, budgetId: budget.id }, orderBy: { itemCode: "asc" } });
    const total = lines.reduce((sum, line) => sum.add(line.amount), new Prisma.Decimal(0));
    return { phaseId, phaseName: phase.name, budgetId: budget.id, version: budget.version, lines, total: total.toFixed(2) };
  }
}
