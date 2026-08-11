import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

/**
 * Progress is computed, never typed in directly — see 02-DATA-MODEL.md §9.
 *   Task.progressPct        → manual, or completedSubtasks/total if it has subtasks
 *   Phase.progressPct       → Σ(task.progressPct × task.weight) / Σ(task.weight)
 *   Project.progressPct     → Σ(phase.progressPct × phase.weight) / Σ(phase.weight),
 *                              falling back to phase.estimatedCost as weight if weights are 0
 * Call the *ForTask variant inside the same transaction as the write that
 * changed the task, so the numbers can never go stale.
 */
@Injectable()
export class RecalcService {
  constructor(private readonly prisma: PrismaService) {}

  async recalculateForTask(taskId: string, tx: Prisma.TransactionClient = this.prisma) {
    const task = await tx.task.findUnique({ where: { id: taskId }, select: { phaseId: true, projectId: true } });
    if (task?.phaseId) await this.recalculatePhase(task.phaseId, tx);
    else if (task?.projectId) await this.recalculateProject(task.projectId, tx);
  }

  async recalculatePhase(phaseId: string, tx: Prisma.TransactionClient = this.prisma) {
    const tasks = await tx.task.findMany({
      where: { phaseId, deletedAt: null, parentTaskId: null },
      select: { progressPct: true, weight: true },
    });

    const totalWeight = tasks.reduce((sum, t) => sum + Number(t.weight), 0);
    const progressPct =
      totalWeight > 0 ? tasks.reduce((sum, t) => sum + Number(t.progressPct) * Number(t.weight), 0) / totalWeight : 0;

    const phase = await tx.phase.update({ where: { id: phaseId }, data: { progressPct }, select: { projectId: true } });
    await this.recalculateProject(phase.projectId, tx);
  }

  async recalculateProject(projectId: string, tx: Prisma.TransactionClient = this.prisma) {
    const phases = await tx.phase.findMany({
      where: { projectId, deletedAt: null },
      select: { progressPct: true, weight: true, estimatedCost: true },
    });

    if (phases.length === 0) return;

    const hasWeights = phases.some((p) => Number(p.weight) > 0);
    const weightOf = (p: (typeof phases)[number]) => (hasWeights ? Number(p.weight) : Number(p.estimatedCost));
    const totalWeight = phases.reduce((sum, p) => sum + weightOf(p), 0);

    const progressPct =
      totalWeight > 0 ? phases.reduce((sum, p) => sum + Number(p.progressPct) * weightOf(p), 0) / totalWeight : 0;

    await tx.project.update({ where: { id: projectId }, data: { progressPct } });
  }

  /** Phase.actualCost = Σ CostEntry.amount where phaseId matches. */
  async recalculatePhaseActualCost(phaseId: string, tx: Prisma.TransactionClient = this.prisma) {
    const agg = await tx.costEntry.aggregate({ where: { phaseId }, _sum: { amount: true } });
    await tx.phase.update({ where: { id: phaseId }, data: { actualCost: agg._sum.amount ?? 0 } });
  }
}
