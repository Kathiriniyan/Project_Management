import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { CodeService } from "../../common/services/code.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { AuditService } from "../audit/audit.service";
import { NotificationsService } from "../notifications/notifications.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { CreateVariationInput, DecideVariationInput, UpdateVariationInput } from "@nexusbuild/contracts";

@Injectable()
export class VariationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: CodeService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(user: AuthContext, projectId: string) {
    await this.access.requireProject(user, projectId);
    return this.prisma.variationOrder.findMany({ where: { projectId }, orderBy: { createdAt: "desc" } });
  }

  async get(user: AuthContext, id: string) {
    const variation = await this.prisma.variationOrder.findUnique({ where: { id }, include: { project: { select: { id: true, name: true, code: true } } } });
    if (!variation) throw new NotFoundException({ code: "NOT_FOUND", message: "Variation order not found" });
    await this.access.assertMember(user, variation.projectId);
    return variation;
  }

  async create(user: AuthContext, projectId: string, input: CreateVariationInput) {
    await this.access.requireProject(user, projectId);
    const code = await this.codes.nextForProject(user.orgId, projectId, "VO", 3);
    const variation = await this.prisma.variationOrder.create({ data: { projectId, code, ...input } });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "VariationOrder", entityId: variation.id, summary: `Raised variation ${code} — ${variation.title}` });
    return variation;
  }

  async update(user: AuthContext, id: string, input: UpdateVariationInput) {
    const variation = await this.get(user, id);
    if (variation.status !== "DRAFT") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Only a draft variation can be edited" });
    return this.prisma.variationOrder.update({ where: { id }, data: input });
  }

  async submit(user: AuthContext, id: string) {
    const variation = await this.get(user, id);
    if (variation.status !== "DRAFT") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Only a draft variation can be submitted" });

    const updated = await this.prisma.variationOrder.update({ where: { id }, data: { status: "SUBMITTED", submittedAt: new Date() } });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "VariationOrder", entityId: id, summary: `Submitted variation ${variation.code}` });

    const managers = await this.prisma.projectMember.findMany({ where: { projectId: variation.projectId, leftAt: null, projectRole: "MANAGER" }, select: { userId: true } });
    await this.notifications.dispatch({
      orgId: user.orgId,
      type: "SYSTEM_ANNOUNCEMENT",
      recipients: managers.map((m) => m.userId).filter((uid) => uid !== user.sub),
      title: "Variation order awaiting approval",
      body: `${variation.code} — ${variation.title} (cost impact ${variation.costImpact.toFixed(2)})`,
      entityType: "VariationOrder",
      entityId: id,
      actionUrl: `/projects/${variation.projectId}/variations`,
    });
    return updated;
  }

  /**
   * Approval books the cost impact against the project so the variation shows
   * up in budget-vs-actual, and records the schedule slip on the project's end
   * date.
   */
  async decide(user: AuthContext, id: string, input: DecideVariationInput) {
    const variation = await this.get(user, id);
    if (variation.status !== "SUBMITTED") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Only a submitted variation can be decided" });

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.variationOrder.update({
        where: { id },
        data: { status: input.approve ? "APPROVED" : "REJECTED", approvedAt: input.approve ? new Date() : null },
      });

      if (input.approve && !variation.costImpact.isZero()) {
        await tx.costEntry.create({
          data: {
            projectId: variation.projectId,
            category: "Variation",
            description: `${variation.code} — ${variation.title}`,
            amount: variation.costImpact,
            incurredOn: new Date(),
            sourceType: "VariationOrder",
            sourceId: variation.id,
          },
        });
      }

      if (input.approve && variation.timeImpactDays !== 0) {
        const project = await tx.project.findUnique({ where: { id: variation.projectId }, select: { endDate: true } });
        if (project?.endDate) {
          const shifted = new Date(project.endDate);
          shifted.setDate(shifted.getDate() + variation.timeImpactDays);
          await tx.project.update({ where: { id: variation.projectId }, data: { endDate: shifted } });
        }
      }
      return row;
    });

    await this.audit.log({
      orgId: user.orgId,
      userId: user.sub,
      action: "STATUS_CHANGED",
      entityType: "VariationOrder",
      entityId: id,
      summary: `${input.approve ? "Approved" : "Rejected"} variation ${variation.code}${input.comment ? ` — ${input.comment}` : ""}`,
    });
    return updated;
  }

  async summary(user: AuthContext, projectId: string) {
    await this.access.requireProject(user, projectId);
    const grouped = await this.prisma.variationOrder.groupBy({ by: ["status"], where: { projectId }, _sum: { costImpact: true, timeImpactDays: true }, _count: true });
    return grouped.map((row) => ({
      status: row.status,
      count: row._count,
      costImpact: (row._sum.costImpact ?? new Prisma.Decimal(0)).toFixed(2),
      timeImpactDays: row._sum.timeImpactDays ?? 0,
    }));
  }
}
