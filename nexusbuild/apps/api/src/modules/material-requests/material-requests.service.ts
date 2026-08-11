import { BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { CodeService } from "../../common/services/code.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { assertTransition } from "../../common/state-machine";
import { AuditService } from "../audit/audit.service";
import { NotificationsService } from "../notifications/notifications.service";
import { ApprovalsService } from "../approvals/approvals.service";
import { MATERIAL_REQUEST_TRANSITIONS, type RequestStatus } from "./request-transitions";
import type { AuthContext } from "../../common/types/auth-context";
import type {
  ApproveRequestInput,
  CreateMaterialRequestInput,
  MaterialRequestItemInput,
  RejectRequestInput,
  UpdateMaterialRequestInput,
} from "@nexusbuild/contracts";

const requestInclude = {
  project: { select: { id: true, name: true, code: true } },
  phase: { select: { id: true, name: true } },
  requestedBy: { select: { id: true, firstName: true, lastName: true, avatarFileId: true } },
  items: {
    include: {
      material: { select: { id: true, name: true, sku: true, unit: true } },
      specialItem: { select: { id: true, name: true, unit: true } },
    },
  },
  _count: { select: { items: true, rfqs: true } },
} satisfies Prisma.MaterialRequestInclude;

@Injectable()
export class MaterialRequestsService {
  private readonly logger = new Logger(MaterialRequestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: CodeService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly approvals: ApprovalsService,
  ) {}

  // ─── Reads ──────────────────────────────────────────────────────────────

  async list(user: AuthContext, params: { page: number; limit: number; projectId?: string; status?: string; q?: string; mine?: boolean }) {
    const scope = await this.access.projectFilter(user);
    const where: Prisma.MaterialRequestWhereInput = {
      orgId: user.orgId,
      deletedAt: null,
      ...scope,
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.status ? { status: params.status as never } : {}),
      ...(params.mine ? { requestedById: user.sub } : {}),
      ...(params.q ? { OR: [{ title: { contains: params.q, mode: "insensitive" } }, { code: { contains: params.q, mode: "insensitive" } }] } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.materialRequest.findMany({ where, include: requestInclude, orderBy: { createdAt: "desc" }, skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.materialRequest.count({ where }),
    ]);
    return { data, meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  async get(user: AuthContext, id: string) {
    const request = await this.prisma.materialRequest.findFirst({ where: { id, orgId: user.orgId, deletedAt: null }, include: requestInclude });
    if (!request) throw new NotFoundException({ code: "NOT_FOUND", message: "Material request not found" });
    await this.access.assertMember(user, request.projectId);

    const approvals = await this.approvals.listFor("MaterialRequest", id);
    return { ...request, approvals };
  }

  // ─── Writes ─────────────────────────────────────────────────────────────

  async create(user: AuthContext, projectId: string, input: CreateMaterialRequestInput) {
    await this.access.requireProject(user, projectId);
    await this.assertItemsResolvable(user, projectId, input.items);

    const code = await this.codes.nextYearly(user.orgId, "MR");
    const lines = input.items.map(priceLine);
    const estimatedTotal = lines.reduce((sum, line) => sum.add(line.estimatedTotal), new Prisma.Decimal(0));

    const request = await this.prisma.materialRequest.create({
      data: {
        orgId: user.orgId,
        projectId,
        phaseId: input.phaseId,
        taskId: input.taskId,
        code,
        title: input.title,
        priority: input.priority,
        requiredByDate: input.requiredByDate,
        deliveryLocation: input.deliveryLocation,
        justification: input.justification,
        currency: input.currency,
        estimatedTotal,
        requestedById: user.sub,
        items: { createMany: { data: lines } },
      },
      include: requestInclude,
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "MaterialRequest", entityId: request.id, summary: `Raised request ${code} — ${request.title}` });
    return request;
  }

  async update(user: AuthContext, id: string, input: UpdateMaterialRequestInput) {
    const request = await this.get(user, id);
    if (request.status !== "DRAFT") {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Only a draft request can be edited" });
    }
    if (request.requestedById !== user.sub && !user.isGlobalRole) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Only the requester can edit this draft" });
    }

    const { items, ...rest } = input;
    const updated = await this.prisma.$transaction(async (tx) => {
      if (items) {
        await this.assertItemsResolvable(user, request.projectId, items);
        const lines = items.map(priceLine);
        await tx.materialRequestItem.deleteMany({ where: { requestId: id } });
        await tx.materialRequestItem.createMany({ data: lines.map((l) => ({ ...l, requestId: id })) });
        const estimatedTotal = lines.reduce((sum, line) => sum.add(line.estimatedTotal), new Prisma.Decimal(0));
        return tx.materialRequest.update({ where: { id }, data: { ...rest, estimatedTotal }, include: requestInclude });
      }
      return tx.materialRequest.update({ where: { id }, data: rest, include: requestInclude });
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "MaterialRequest", entityId: id, summary: `Updated request ${request.code}` });
    return updated;
  }

  async delete(user: AuthContext, id: string) {
    const request = await this.get(user, id);
    if (request.status !== "DRAFT") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Only a draft request can be deleted" });
    await this.prisma.materialRequest.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "DELETE", entityType: "MaterialRequest", entityId: id, summary: `Deleted request ${request.code}` });
  }

  // ─── Lifecycle ──────────────────────────────────────────────────────────

  /** DRAFT → SUBMITTED → (auto) PENDING_APPROVAL, materialising the approval chain in the same transaction. */
  async submit(user: AuthContext, id: string) {
    const request = await this.get(user, id);
    assertTransition(MATERIAL_REQUEST_TRANSITIONS, request.status as RequestStatus, "SUBMITTED");
    if (request.items.length === 0) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Add at least one line before submitting" });

    const { updated, steps } = await this.prisma.$transaction(async (tx) => {
      const materialised = await this.approvals.materialise(tx, {
        orgId: user.orgId,
        entityType: "MaterialRequest",
        entityId: id,
        requestId: id,
        amount: Number(request.estimatedTotal),
      });

      // No chain step applies (amount below every threshold and no zero-threshold
      // step configured) — the request is approved on submission.
      const status: RequestStatus = materialised.length === 0 ? "APPROVED" : "PENDING_APPROVAL";
      const row = await tx.materialRequest.update({
        where: { id },
        data: { status, submittedAt: new Date(), ...(status === "APPROVED" ? { approvedAt: new Date() } : {}) },
        include: requestInclude,
      });
      return { updated: row, steps: materialised };
    });

    await this.audit.log({
      orgId: user.orgId,
      userId: user.sub,
      action: "STATUS_CHANGED",
      entityType: "MaterialRequest",
      entityId: id,
      summary: `Submitted request ${request.code} (${steps.length} approval step${steps.length === 1 ? "" : "s"})`,
    });

    if (steps.length > 0) {
      await this.notifyApprovers(user, updated.id, steps[0]!.roleKey, updated.projectId, `${updated.code} — ${updated.title}`);
    } else {
      await this.notifications.dispatch({
        orgId: user.orgId,
        type: "MATERIAL_REQUEST_APPROVED",
        recipients: [updated.requestedById],
        title: "Material request approved",
        body: `${updated.code} was auto-approved (below every approval threshold)`,
        entityType: "MaterialRequest",
        entityId: id,
        actionUrl: `/material-requests/${id}`,
      });
    }
    return updated;
  }

  async approve(user: AuthContext, id: string, input: ApproveRequestInput) {
    const request = await this.get(user, id);
    assertTransition(MATERIAL_REQUEST_TRANSITIONS, request.status as RequestStatus, "APPROVED");

    const { updated, outcome } = await this.prisma.$transaction(async (tx) => {
      const result = await this.approvals.decide(tx, user, {
        entityType: "MaterialRequest",
        entityId: id,
        approve: true,
        comment: input.comment,
        requesterId: request.requestedById,
      });

      const row = result.isFullyApproved
        ? await tx.materialRequest.update({ where: { id }, data: { status: "APPROVED", approvedAt: new Date() }, include: requestInclude })
        : await tx.materialRequest.findUniqueOrThrow({ where: { id }, include: requestInclude });

      return { updated: row, outcome: result };
    });

    await this.audit.log({
      orgId: user.orgId,
      userId: user.sub,
      action: outcome.isFullyApproved ? "STATUS_CHANGED" : "UPDATE",
      entityType: "MaterialRequest",
      entityId: id,
      summary: outcome.isFullyApproved
        ? `Approved request ${request.code} — fully approved`
        : `Approved request ${request.code} — ${outcome.remainingSteps} step(s) remaining`,
    });

    if (outcome.isFullyApproved) {
      await this.notifications.dispatch({
        orgId: user.orgId,
        type: "MATERIAL_REQUEST_APPROVED",
        recipients: [request.requestedById, ...(await this.procurementUserIds(user.orgId))],
        title: "Material request approved",
        body: `${request.code} — ${request.title} is approved and ready for RFQ`,
        entityType: "MaterialRequest",
        entityId: id,
        actionUrl: `/material-requests/${id}`,
      });
    } else {
      const next = await this.approvals.currentStep("MaterialRequest", id);
      if (next?.approverRoleId) {
        const role = await this.prisma.role.findUnique({ where: { id: next.approverRoleId }, select: { key: true } });
        if (role) await this.notifyApprovers(user, id, role.key, request.projectId, `${request.code} — ${request.title}`);
      }
    }
    return updated;
  }

  async reject(user: AuthContext, id: string, input: RejectRequestInput) {
    const request = await this.get(user, id);
    assertTransition(MATERIAL_REQUEST_TRANSITIONS, request.status as RequestStatus, "REJECTED");

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.approvals.decide(tx, user, {
        entityType: "MaterialRequest",
        entityId: id,
        approve: false,
        comment: input.reason,
        requesterId: request.requestedById,
      });
      return tx.materialRequest.update({ where: { id }, data: { status: "REJECTED", rejectedAt: new Date(), rejectionReason: input.reason }, include: requestInclude });
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "MaterialRequest", entityId: id, summary: `Rejected request ${request.code} — ${input.reason}` });
    await this.notifications.dispatch({
      orgId: user.orgId,
      type: "MATERIAL_REQUEST_REJECTED",
      recipients: [request.requestedById],
      title: "Material request rejected",
      body: `${request.code} was rejected: ${input.reason}`,
      entityType: "MaterialRequest",
      entityId: id,
      actionUrl: `/material-requests/${id}`,
    });
    return updated;
  }

  async cancel(user: AuthContext, id: string) {
    const request = await this.get(user, id);
    assertTransition(MATERIAL_REQUEST_TRANSITIONS, request.status as RequestStatus, "CANCELLED");

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.approval.updateMany({ where: { entityType: "MaterialRequest", entityId: id, status: "PENDING" }, data: { status: "SKIPPED", decidedAt: new Date() } });
      return tx.materialRequest.update({ where: { id }, data: { status: "CANCELLED" }, include: requestInclude });
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "MaterialRequest", entityId: id, summary: `Cancelled request ${request.code}` });
    return updated;
  }

  /**
   * Called by the procurement modules as the chain advances — RFQ issued,
   * quotation awarded, goods received. Keeps the request's status in step with
   * the documents downstream of it without those modules knowing the map.
   *
   * Best-effort by design: the downstream document is the source of truth and
   * has already been written, so a request sitting in an unexpected state
   * (someone cancelled it mid-flight, or a second PO was issued against an
   * already-ordered request) must not fail the caller's operation. The skip is
   * logged rather than thrown.
   */
  async advance(orgId: string, requestId: string, to: RequestStatus): Promise<void> {
    const request = await this.prisma.materialRequest.findFirst({ where: { id: requestId, orgId, deletedAt: null } });
    if (!request) return;
    if (request.status === to) return;

    const from = request.status as RequestStatus;
    if (!MATERIAL_REQUEST_TRANSITIONS[from]?.[to]) {
      this.logger.warn(`Skipped status sync for ${request.code}: ${from} → ${to} is not a legal transition`);
      return;
    }

    await this.prisma.materialRequest.update({ where: { id: requestId }, data: { status: to } });
    await this.audit.log({ orgId, action: "STATUS_CHANGED", entityType: "MaterialRequest", entityId: requestId, summary: `${request.code} ${from} → ${to}` });
  }

  // ─── Helpers ────────────────────────────────────────────────────────────

  /** Rejects lines pointing at another org's material or another project's special item. */
  private async assertItemsResolvable(user: AuthContext, projectId: string, items: MaterialRequestItemInput[]) {
    const materialIds = items.map((i) => i.materialId).filter((id): id is string => Boolean(id));
    const specialItemIds = items.map((i) => i.specialItemId).filter((id): id is string => Boolean(id));

    if (materialIds.length > 0) {
      const found = await this.prisma.material.count({ where: { id: { in: materialIds }, orgId: user.orgId, deletedAt: null } });
      if (found !== new Set(materialIds).size) {
        throw new BadRequestException({ code: "VALIDATION_ERROR", message: "One or more materials do not exist in this organisation's catalog" });
      }
    }
    if (specialItemIds.length > 0) {
      const found = await this.prisma.specialItem.count({ where: { id: { in: specialItemIds }, projectId, deletedAt: null } });
      if (found !== new Set(specialItemIds).size) {
        throw new BadRequestException({ code: "VALIDATION_ERROR", message: "One or more special items do not belong to this project" });
      }
    }
  }

  private async procurementUserIds(orgId: string): Promise<string[]> {
    const users = await this.prisma.user.findMany({ where: { orgId, status: "ACTIVE", role: { key: "PROCUREMENT" } }, select: { id: true } });
    return users.map((u) => u.id);
  }

  /** Global-scoped roles get notified org-wide; project-scoped roles only within the project. */
  private async notifyApprovers(user: AuthContext, requestId: string, roleKey: string, projectId: string, summary: string) {
    const chain = await this.approvals.getChain(user.orgId);
    const step = chain.find((s) => s.roleKey === roleKey);

    const recipients = await this.prisma.user.findMany({
      where: {
        orgId: user.orgId,
        status: "ACTIVE",
        role: { key: roleKey },
        ...(step?.scope === "project" ? { projectMemberships: { some: { projectId, leftAt: null } } } : {}),
      },
      select: { id: true },
    });

    await this.notifications.dispatch({
      orgId: user.orgId,
      type: "MATERIAL_REQUEST_SUBMITTED",
      recipients: recipients.map((r) => r.id).filter((id) => id !== user.sub),
      title: "Material request awaiting your approval",
      body: summary,
      entityType: "MaterialRequest",
      entityId: requestId,
      actionUrl: `/material-requests/${requestId}`,
    });
  }
}

function priceLine(item: MaterialRequestItemInput) {
  const quantity = new Prisma.Decimal(item.quantity);
  const unitPrice = new Prisma.Decimal(item.estimatedUnitPrice);
  return {
    materialId: item.materialId ?? null,
    specialItemId: item.specialItemId ?? null,
    descriptionOverride: item.descriptionOverride ?? null,
    quantity,
    unit: item.unit as never,
    estimatedUnitPrice: unitPrice,
    estimatedTotal: quantity.mul(unitPrice),
    notes: item.notes ?? null,
  };
}
