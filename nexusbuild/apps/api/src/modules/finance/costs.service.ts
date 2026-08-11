import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { AuditService } from "../audit/audit.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { CreateCostEntryInput } from "@nexusbuild/contracts";

@Injectable()
export class CostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthContext, projectId: string, params: { page: number; limit: number; category?: string; from?: Date; to?: Date }) {
    await this.access.requireProject(user, projectId);
    const where: Prisma.CostEntryWhereInput = {
      projectId,
      ...(params.category ? { category: params.category } : {}),
      ...(params.from || params.to ? { incurredOn: { ...(params.from ? { gte: params.from } : {}), ...(params.to ? { lte: params.to } : {}) } } : {}),
    };

    const [data, total, sum] = await Promise.all([
      this.prisma.costEntry.findMany({ where, orderBy: { incurredOn: "desc" }, skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.costEntry.count({ where }),
      this.prisma.costEntry.aggregate({ where, _sum: { amount: true } }),
    ]);

    return {
      data,
      meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit), totalAmount: (sum._sum.amount ?? new Prisma.Decimal(0)).toFixed(2) },
    };
  }

  async byCategory(user: AuthContext, projectId: string) {
    await this.access.requireProject(user, projectId);
    const grouped = await this.prisma.costEntry.groupBy({ by: ["category"], where: { projectId }, _sum: { amount: true } });
    return grouped
      .map((row) => ({ category: row.category, amount: (row._sum.amount ?? new Prisma.Decimal(0)).toFixed(2) }))
      .sort((a, b) => Number(b.amount) - Number(a.amount));
  }

  /** Manual entries only — PO and time-log costs are written by their own services. */
  async create(user: AuthContext, projectId: string, input: CreateCostEntryInput) {
    await this.access.requireProject(user, projectId);
    const entry = await this.prisma.costEntry.create({ data: { projectId, ...input, sourceType: "Manual" } });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "CostEntry", entityId: entry.id, summary: `Recorded cost ${entry.currency} ${entry.amount.toFixed(2)} — ${entry.description}` });
    return entry;
  }

  async delete(user: AuthContext, projectId: string, id: string) {
    await this.access.requireProject(user, projectId);
    // Auto-generated rows stay tied to their source document — deleting one
    // here would silently desync actual cost from the PO it came from.
    const deleted = await this.prisma.costEntry.deleteMany({ where: { id, projectId, sourceType: "Manual" } });
    if (deleted.count > 0) {
      await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "DELETE", entityType: "CostEntry", entityId: id, summary: "Deleted manual cost entry" });
    }
    return { deleted: deleted.count };
  }
}
