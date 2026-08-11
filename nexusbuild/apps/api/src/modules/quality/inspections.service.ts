import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { CodeService } from "../../common/services/code.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { AuditService } from "../audit/audit.service";
import { SnagsService } from "./snags.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { ConductInspectionInput, CreateInspectionInput } from "@nexusbuild/contracts";

const inspectionInclude = {
  phase: { select: { id: true, name: true } },
  items: { orderBy: { sequence: "asc" } },
  snags: { select: { id: true, code: true, title: true, status: true, severity: true } },
  files: { where: { deletedAt: null }, select: { id: true, originalName: true, mimeType: true } },
} satisfies Prisma.InspectionInclude;

@Injectable()
export class InspectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: CodeService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly snags: SnagsService,
  ) {}

  async list(user: AuthContext, params: { page: number; limit: number; projectId?: string; result?: string }) {
    const scope = await this.access.projectFilter(user);
    const where: Prisma.InspectionWhereInput = {
      project: { orgId: user.orgId },
      ...scope,
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.result ? { result: params.result as never } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.inspection.findMany({ where, include: inspectionInclude, orderBy: { createdAt: "desc" }, skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.inspection.count({ where }),
    ]);
    return { data, meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  async get(user: AuthContext, id: string) {
    const inspection = await this.prisma.inspection.findFirst({ where: { id, project: { orgId: user.orgId } }, include: inspectionInclude });
    if (!inspection) throw new NotFoundException({ code: "NOT_FOUND", message: "Inspection not found" });
    await this.access.assertMember(user, inspection.projectId);
    return inspection;
  }

  async create(user: AuthContext, projectId: string, input: CreateInspectionInput) {
    await this.access.requireProject(user, projectId);
    const code = await this.codes.nextForProject(user.orgId, projectId, "INS");

    const inspection = await this.prisma.inspection.create({
      data: {
        projectId,
        phaseId: input.phaseId,
        taskId: input.taskId,
        code,
        title: input.title,
        type: input.type,
        scheduledAt: input.scheduledAt,
        inspectorId: input.inspectorId ?? user.sub,
        remarks: input.remarks,
        items: { createMany: { data: input.items.map((i) => ({ sequence: i.sequence, label: i.label })) } },
      },
      include: inspectionInclude,
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "Inspection", entityId: inspection.id, summary: `Scheduled inspection ${code} — ${inspection.title}` });
    return inspection;
  }

  /**
   * Records the checklist and rolls it up: any FAIL fails the inspection, any
   * CONDITIONAL_PASS downgrades it, otherwise it passes. Failed lines raise
   * snags automatically — that hand-off is the whole point of running the
   * checklist in the system rather than on paper.
   */
  async conduct(user: AuthContext, id: string, input: ConductInspectionInput) {
    const inspection = await this.get(user, id);
    if (inspection.inspectedAt) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "This inspection has already been conducted" });

    const knownItems = new Map(inspection.items.map((i) => [i.id, i]));
    for (const line of input.items) {
      if (!knownItems.has(line.id)) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "A checklist line does not belong to this inspection" });
    }

    const results = input.items.map((i) => i.result).filter(Boolean);
    const overall = results.includes("FAIL") ? "FAIL" : results.includes("CONDITIONAL_PASS") ? "CONDITIONAL_PASS" : results.length > 0 ? "PASS" : "NOT_APPLICABLE";

    await this.prisma.$transaction(async (tx) => {
      for (const line of input.items) {
        await tx.inspectionItem.update({ where: { id: line.id }, data: { isChecked: line.isChecked, result: line.result, remarks: line.remarks } });
      }
      await tx.inspection.update({ where: { id }, data: { inspectedAt: input.inspectedAt ?? new Date(), result: overall, remarks: input.remarks ?? inspection.remarks } });
    });

    if (input.raiseSnagsForFailures) {
      for (const line of input.items.filter((i) => i.result === "FAIL")) {
        const item = knownItems.get(line.id)!;
        await this.snags.create(user, inspection.projectId, {
          title: `${inspection.code}: ${item.label}`,
          description: line.remarks ?? `Failed during inspection ${inspection.code}`,
          severity: "MAJOR",
          inspectionId: id,
        });
      }
    }

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "Inspection", entityId: id, summary: `Conducted inspection ${inspection.code} — ${overall}` });
    return this.get(user, id);
  }
}
