import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma/prisma.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { CreateTimeLogInput } from "@nexusbuild/contracts";

const HOURS_PER_DAY = 8;

@Injectable()
export class TimeLogsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthContext, projectId: string, input: CreateTimeLogInput) {
    return this.prisma.timeLog.create({
      data: { projectId, userId: user.sub, taskId: input.taskId, date: input.date, hours: input.hours, notes: input.notes },
    });
  }

  list(projectId: string) {
    return this.prisma.timeLog.findMany({
      where: { projectId },
      include: { user: { select: { firstName: true, lastName: true } }, task: { select: { title: true, code: true } } },
      orderBy: { date: "desc" },
      take: 100,
    });
  }

  /**
   * Approving time books its labour cost against the project, so
   * budget-vs-actual reflects wages as well as procurement (ticket 11.2).
   * Rate comes from the worker's `dailyWageRate` over an 8-hour day; a worker
   * with no rate on file logs no cost rather than a zero-value row.
   */
  async approve(user: AuthContext, id: string) {
    const existing = await this.prisma.timeLog.findUnique({
      where: { id },
      include: { user: { select: { firstName: true, lastName: true, dailyWageRate: true } }, task: { select: { phaseId: true } } },
    });
    if (!existing) throw new NotFoundException({ code: "NOT_FOUND", message: "Time log not found" });
    if (existing.isApproved) return existing;

    return this.prisma.$transaction(async (tx) => {
      const approved = await tx.timeLog.update({ where: { id }, data: { isApproved: true, approvedById: user.sub } });

      const dailyRate = existing.user.dailyWageRate;
      if (dailyRate && dailyRate.gt(0)) {
        await tx.costEntry.create({
          data: {
            projectId: existing.projectId,
            phaseId: existing.task?.phaseId ?? null,
            category: "Labour",
            description: `${existing.user.firstName} ${existing.user.lastName} — ${existing.hours.toFixed(2)}h`,
            amount: dailyRate.div(HOURS_PER_DAY).mul(existing.hours),
            incurredOn: existing.date,
            sourceType: "TimeLog",
            sourceId: existing.id,
          },
        });
      }
      return approved;
    });
  }
}
