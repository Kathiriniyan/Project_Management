import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { MembershipService } from "../../common/services/membership.service";
import type { AuthContext } from "../../common/types/auth-context";
import { approvalChainSchema, type ApprovalStepConfig } from "@nexusbuild/contracts";

export const APPROVAL_CHAIN_SETTING = "approval.material_request";

/**
 * The chain shipped with the product. An admin overrides it per organisation
 * from the approval-chain settings page; this is what a fresh org gets.
 */
export const DEFAULT_APPROVAL_CHAIN: ApprovalStepConfig[] = [
  { step: 1, roleKey: "PROJECT_MANAGER", scope: "project", thresholdAmount: 0 },
  { step: 2, roleKey: "ADMIN", scope: "global", thresholdAmount: 500_000 },
  { step: 3, roleKey: "SUPER_ADMIN", scope: "global", thresholdAmount: 5_000_000 },
];

export interface ApprovalOutcome {
  /** True once every materialised step has been approved. */
  isFullyApproved: boolean;
  /** True if this decision rejected the entity outright. */
  isRejected: boolean;
  remainingSteps: number;
}

/**
 * Generic multi-step approval engine (03-BACKEND-NESTJS.md §6). It knows
 * nothing about material requests specifically — the entity type is a string
 * — so variation orders and invoices can reuse it without a second engine.
 */
@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly membership: MembershipService,
  ) {}

  async getChain(orgId: string): Promise<ApprovalStepConfig[]> {
    const setting = await this.prisma.systemSetting.findUnique({ where: { orgId_key: { orgId, key: APPROVAL_CHAIN_SETTING } } });
    if (!setting) return DEFAULT_APPROVAL_CHAIN;

    const parsed = approvalChainSchema.safeParse(setting.value);
    // A hand-edited setting must never brick approvals — fall back loudly-safe.
    return parsed.success ? [...parsed.data.steps].sort((a, b) => a.step - b.step) : DEFAULT_APPROVAL_CHAIN;
  }

  async setChain(orgId: string, steps: ApprovalStepConfig[]): Promise<ApprovalStepConfig[]> {
    const ordered = [...steps].sort((a, b) => a.step - b.step);
    await this.prisma.systemSetting.upsert({
      where: { orgId_key: { orgId, key: APPROVAL_CHAIN_SETTING } },
      update: { value: { steps: ordered } as Prisma.InputJsonValue },
      create: { orgId, key: APPROVAL_CHAIN_SETTING, value: { steps: ordered } as Prisma.InputJsonValue },
    });
    return ordered;
  }

  /**
   * Creates the Approval rows for one entity: every step whose threshold the
   * amount reaches. A 900k request under the default chain materialises step 1
   * (PM) and step 2 (Admin) but not step 3.
   */
  async materialise(
    tx: Prisma.TransactionClient,
    params: { orgId: string; entityType: string; entityId: string; requestId?: string; amount: number },
  ): Promise<Array<{ step: number; roleKey: string }>> {
    const chain = await this.getChain(params.orgId);
    const applicable = chain.filter((step) => params.amount >= step.thresholdAmount);
    if (applicable.length === 0) return [];

    // System roles are org-independent (`orgId` is null); an organisation may
    // also define a custom role under the same key. Match both and let the
    // org-specific one win, or the chain silently materialises zero steps and
    // every request approves itself on submission.
    const roles = await tx.role.findMany({
      where: { key: { in: applicable.map((s) => s.roleKey) }, deletedAt: null, OR: [{ orgId: params.orgId }, { orgId: null }] },
      select: { id: true, key: true, orgId: true },
    });
    const roleIdByKey = new Map<string, string>();
    for (const role of roles) {
      if (role.orgId === params.orgId || !roleIdByKey.has(role.key)) roleIdByKey.set(role.key, role.id);
    }

    // Drop any stale rows first so a resubmitted request doesn't accumulate history.
    await tx.approval.deleteMany({ where: { entityType: params.entityType, entityId: params.entityId } });

    const materialised: Array<{ step: number; roleKey: string }> = [];
    for (const step of applicable) {
      const roleId = roleIdByKey.get(step.roleKey);
      if (!roleId) continue; // a chain referencing a deleted custom role simply skips that step
      await tx.approval.create({
        data: {
          entityType: params.entityType,
          entityId: params.entityId,
          requestId: params.requestId,
          step: step.step,
          approverRoleId: roleId,
          thresholdAmount: new Prisma.Decimal(step.thresholdAmount),
          status: "PENDING",
        },
      });
      materialised.push({ step: step.step, roleKey: step.roleKey });
    }
    return materialised;
  }

  async listFor(entityType: string, entityId: string) {
    return this.prisma.approval.findMany({
      where: { entityType, entityId },
      include: { approver: { select: { id: true, firstName: true, lastName: true } } },
      orderBy: { step: "asc" },
    });
  }

  /** The lowest-numbered step still pending — only that step can be acted on. */
  async currentStep(entityType: string, entityId: string) {
    return this.prisma.approval.findFirst({ where: { entityType, entityId, status: "PENDING" }, orderBy: { step: "asc" } });
  }

  /**
   * Records one decision. Rejection short-circuits: every later step is marked
   * SKIPPED so the timeline shows why it stopped.
   */
  async decide(
    tx: Prisma.TransactionClient,
    user: AuthContext,
    params: { entityType: string; entityId: string; approve: boolean; comment?: string; requesterId: string },
  ): Promise<ApprovalOutcome> {
    const pending = await tx.approval.findMany({ where: { entityType: params.entityType, entityId: params.entityId, status: "PENDING" }, orderBy: { step: "asc" } });
    if (pending.length === 0) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "There is nothing awaiting approval on this record" });
    }

    const current = pending[0]!;
    if (current.approverRoleId !== user.roleId && !user.can("*")) {
      throw new ForbiddenException({ code: "NOT_YOUR_APPROVAL_STEP", message: "This approval step is assigned to a different role" });
    }
    if (params.requesterId === user.sub) {
      throw new ForbiddenException({ code: "SELF_APPROVAL_BLOCKED", message: "You cannot approve your own request" });
    }

    await tx.approval.update({
      where: { id: current.id },
      data: { status: params.approve ? "APPROVED" : "REJECTED", approverId: user.sub, decidedAt: new Date(), comment: params.comment },
    });

    if (!params.approve) {
      await tx.approval.updateMany({
        where: { entityType: params.entityType, entityId: params.entityId, status: "PENDING" },
        data: { status: "SKIPPED", decidedAt: new Date() },
      });
      return { isFullyApproved: false, isRejected: true, remainingSteps: 0 };
    }

    const remaining = pending.length - 1;
    return { isFullyApproved: remaining === 0, isRejected: false, remainingSteps: remaining };
  }

  /**
   * Everything waiting on this user right now: their role owns the current
   * step, they aren't the requester, and — for project-scoped steps — they
   * are a member of the project.
   */
  async pendingForUser(user: AuthContext) {
    const candidates = await this.prisma.approval.findMany({
      where: { status: "PENDING", approverRoleId: user.roleId, entityType: "MaterialRequest" },
      include: {
        request: {
          include: {
            project: { select: { id: true, name: true, code: true } },
            requestedBy: { select: { id: true, firstName: true, lastName: true } },
            _count: { select: { items: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    const memberProjectIds = user.isGlobalRole ? null : new Set((await this.membership.getForUser(user.sub)).map((m) => m.projectId));

    const actionable = [];
    for (const approval of candidates) {
      const request = approval.request;
      if (!request || request.deletedAt || request.status !== "PENDING_APPROVAL") continue;
      if (request.requestedById === user.sub) continue;
      if (memberProjectIds && !memberProjectIds.has(request.projectId)) continue;

      // Only the lowest pending step is actionable.
      const current = await this.currentStep("MaterialRequest", request.id);
      if (!current || current.id !== approval.id) continue;

      actionable.push({ approvalId: approval.id, step: approval.step, request });
    }
    return actionable;
  }

  async pendingCountForUser(user: AuthContext): Promise<number> {
    return (await this.pendingForUser(user)).length;
  }
}
