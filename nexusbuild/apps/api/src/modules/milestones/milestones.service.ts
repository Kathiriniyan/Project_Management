import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { CreateMilestoneInput } from "@nexusbuild/contracts";

@Injectable()
export class MilestonesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list(projectId: string) {
    return this.prisma.milestone.findMany({ where: { projectId }, orderBy: { dueDate: "asc" } });
  }

  async create(user: AuthContext, projectId: string, input: CreateMilestoneInput) {
    const milestone = await this.prisma.milestone.create({
      data: { projectId, name: input.name, description: input.description, phaseId: input.phaseId, dueDate: input.dueDate, isBillable: input.isBillable, billingAmount: input.billingAmount },
    });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "Milestone", entityId: milestone.id, summary: `Created milestone ${milestone.name}` });
    return milestone;
  }

  async achieve(user: AuthContext, id: string) {
    const milestone = await this.prisma.milestone.findUnique({ where: { id } });
    if (!milestone) throw new NotFoundException({ code: "NOT_FOUND", message: "Milestone not found" });
    const updated = await this.prisma.milestone.update({ where: { id }, data: { status: "ACHIEVED", achievedAt: new Date() } });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "Milestone", entityId: id, summary: `Milestone ${updated.name} achieved` });
    return updated;
  }
}
