import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { CodeService } from "../../common/services/code.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { MailService } from "../../infra/mail/mail.service";
import { quotationOutcomeMail } from "../../infra/mail/templates";
import { AuditService } from "../audit/audit.service";
import { NotificationsService } from "../notifications/notifications.service";
import { PurchaseOrdersService } from "../purchase-orders/purchase-orders.service";
import { MaterialRequestsService } from "../material-requests/material-requests.service";
import type { AuthContext } from "../../common/types/auth-context";
import type {
  ComparisonResult,
  ComparisonRow,
  CreateQuotationInput,
  QuotationItemInput,
  RejectQuotationInput,
  ScoreQuotationInput,
  UpdateQuotationInput,
} from "@nexusbuild/contracts";

const quotationInclude = {
  vendor: { select: { id: true, code: true, companyName: true, email: true, rating: true } },
  rfq: { select: { id: true, code: true, title: true, requestId: true } },
  items: { include: { material: { select: { id: true, name: true, sku: true } } } },
  files: { where: { deletedAt: null }, select: { id: true, originalName: true, mimeType: true, sizeBytes: true } },
} satisfies Prisma.QuotationInclude;

@Injectable()
export class QuotationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: CodeService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
    private readonly purchaseOrders: PurchaseOrdersService,
    private readonly requests: MaterialRequestsService,
  ) {}

  // ─── Reads ──────────────────────────────────────────────────────────────

  async list(user: AuthContext, params: { page: number; limit: number; rfqId?: string; vendorId?: string; projectId?: string; status?: string }) {
    const scope = await this.access.projectFilter(user);
    const where: Prisma.QuotationWhereInput = {
      orgId: user.orgId,
      deletedAt: null,
      ...scope,
      ...(params.rfqId ? { rfqId: params.rfqId } : {}),
      ...(params.vendorId ? { vendorId: params.vendorId } : {}),
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.status ? { status: params.status as never } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.quotation.findMany({ where, include: quotationInclude, orderBy: { createdAt: "desc" }, skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.quotation.count({ where }),
    ]);
    return { data, meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  async get(user: AuthContext, id: string) {
    const quotation = await this.prisma.quotation.findFirst({ where: { id, orgId: user.orgId, deletedAt: null }, include: quotationInclude });
    if (!quotation) throw new NotFoundException({ code: "NOT_FOUND", message: "Quotation not found" });
    await this.access.assertMember(user, quotation.projectId);
    return quotation;
  }

  // ─── Writes ─────────────────────────────────────────────────────────────

  /** Quotes arrive by email or fax — procurement records them against the RFQ on the vendor's behalf. */
  async create(user: AuthContext, input: CreateQuotationInput) {
    const projectId = await this.resolveProjectId(user, input);
    await this.access.requireProject(user, projectId);

    const vendor = await this.prisma.vendor.findFirst({ where: { id: input.vendorId, orgId: user.orgId, deletedAt: null } });
    if (!vendor) throw new NotFoundException({ code: "NOT_FOUND", message: "Vendor not found" });
    if (vendor.status === "BLACKLISTED") throw new BadRequestException({ code: "VALIDATION_ERROR", message: `${vendor.companyName} is blacklisted` });

    if (input.rfqId) {
      const invited = await this.prisma.rfqVendor.findUnique({ where: { rfqId_vendorId: { rfqId: input.rfqId, vendorId: input.vendorId } } });
      if (!invited) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "This vendor was not invited to the RFQ" });
    }

    const lines = input.items.map(priceLine);
    const totals = sumLines(lines, input.discountAmount);
    const code = await this.codes.nextYearly(user.orgId, "QT");

    const quotation = await this.prisma.$transaction(async (tx) => {
      const created = await tx.quotation.create({
        data: {
          orgId: user.orgId,
          projectId,
          rfqId: input.rfqId,
          vendorId: input.vendorId,
          code,
          title: input.title,
          status: "SUBMITTED",
          quotedAt: input.quotedAt ?? new Date(),
          validUntil: input.validUntil,
          deliveryDays: input.deliveryDays,
          discountAmount: new Prisma.Decimal(input.discountAmount),
          currency: input.currency,
          paymentTerms: input.paymentTerms,
          warrantyTerms: input.warrantyTerms,
          notes: input.notes,
          ...totals,
          items: { createMany: { data: lines } },
        },
        include: quotationInclude,
      });

      if (input.rfqId) {
        await tx.rfqVendor.update({ where: { rfqId_vendorId: { rfqId: input.rfqId, vendorId: input.vendorId } }, data: { respondedAt: new Date() } });
      }
      return created;
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "Quotation", entityId: quotation.id, summary: `Recorded quotation ${code} from ${vendor.companyName}` });

    // First quote against an RFQ moves the originating request to QUOTED.
    if (quotation.rfq?.requestId) {
      await this.requests.advance(user.orgId, quotation.rfq.requestId, "QUOTED");
    }

    await this.notifyReviewers(user, quotation.projectId, quotation.id, `${code} received from ${vendor.companyName}`);
    return quotation;
  }

  async update(user: AuthContext, id: string, input: UpdateQuotationInput) {
    const quotation = await this.get(user, id);
    if (["AWARDED", "REJECTED", "EXPIRED"].includes(quotation.status)) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: `A ${quotation.status.toLowerCase()} quotation cannot be edited` });
    }

    const { items, discountAmount, ...rest } = input;
    const updated = await this.prisma.$transaction(async (tx) => {
      if (items) {
        const lines = items.map(priceLine);
        await tx.quotationItem.deleteMany({ where: { quotationId: id } });
        await tx.quotationItem.createMany({ data: lines.map((l) => ({ ...l, quotationId: id })) });
        const totals = sumLines(lines, discountAmount ?? Number(quotation.discountAmount));
        return tx.quotation.update({ where: { id }, data: { ...rest, ...totals, ...(discountAmount !== undefined ? { discountAmount: new Prisma.Decimal(discountAmount) } : {}) }, include: quotationInclude });
      }
      return tx.quotation.update({ where: { id }, data: rest, include: quotationInclude });
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Quotation", entityId: id, summary: `Updated quotation ${quotation.code}` });
    return updated;
  }

  async score(user: AuthContext, id: string, input: ScoreQuotationInput) {
    await this.get(user, id);
    return this.prisma.quotation.update({ where: { id }, data: input, include: quotationInclude });
  }

  async shortlist(user: AuthContext, id: string) {
    const quotation = await this.get(user, id);
    if (!["SUBMITTED", "UNDER_REVIEW"].includes(quotation.status)) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Only a submitted quotation can be shortlisted" });
    }
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "Quotation", entityId: id, summary: `Shortlisted ${quotation.code}` });
    return this.prisma.quotation.update({ where: { id }, data: { status: "SHORTLISTED" }, include: quotationInclude });
  }

  async reject(user: AuthContext, id: string, input: RejectQuotationInput) {
    const quotation = await this.get(user, id);
    if (quotation.status === "AWARDED") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "An awarded quotation cannot be rejected" });

    const updated = await this.prisma.quotation.update({ where: { id }, data: { status: "REJECTED", rejectionReason: input.reason }, include: quotationInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "Quotation", entityId: id, summary: `Rejected ${quotation.code} — ${input.reason}` });
    return updated;
  }

  /**
   * The award. Marks the winner, rejects every sibling on the same RFQ, closes
   * the RFQ, drafts the purchase order, notifies all invited vendors, and moves
   * the originating material request to ORDERED.
   */
  async award(user: AuthContext, id: string) {
    const quotation = await this.get(user, id);
    if (quotation.status === "AWARDED") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Already awarded" });
    if (["REJECTED", "EXPIRED"].includes(quotation.status)) throw new BadRequestException({ code: "VALIDATION_ERROR", message: `A ${quotation.status.toLowerCase()} quotation cannot be awarded` });
    if (quotation.validUntil && quotation.validUntil < new Date()) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: `This quotation expired on ${quotation.validUntil.toISOString().slice(0, 10)}` });
    }

    const siblings = quotation.rfqId
      ? await this.prisma.quotation.findMany({ where: { rfqId: quotation.rfqId, id: { not: id }, deletedAt: null }, include: { vendor: { select: { companyName: true, email: true } } } })
      : [];

    await this.prisma.$transaction(async (tx) => {
      await tx.quotation.update({ where: { id }, data: { status: "AWARDED", awardedAt: new Date(), awardedById: user.sub } });
      if (siblings.length > 0) {
        await tx.quotation.updateMany({
          where: { id: { in: siblings.map((s) => s.id) } },
          data: { status: "REJECTED", rejectionReason: `Award went to ${quotation.vendor.companyName}` },
        });
      }
      if (quotation.rfqId) {
        await tx.rfq.update({ where: { id: quotation.rfqId }, data: { status: "AWARDED", awardedQuotationId: id, closedAt: new Date() } });
      }
    });

    const po = await this.purchaseOrders.createFromQuotation(user, id);

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "Quotation", entityId: id, summary: `Awarded ${quotation.code} to ${quotation.vendor.companyName} — drafted ${po.code}` });

    const rfqCode = quotation.rfq?.code ?? quotation.code;
    if (quotation.vendor.email) {
      await this.mail.send(quotation.vendor.email, quotationOutcomeMail({ vendorName: quotation.vendor.companyName, rfqCode, awarded: true }));
    }
    for (const sibling of siblings) {
      if (sibling.vendor.email) {
        await this.mail.send(sibling.vendor.email, quotationOutcomeMail({ vendorName: sibling.vendor.companyName, rfqCode, awarded: false }));
      }
    }

    await this.notifyReviewers(user, quotation.projectId, id, `${quotation.code} awarded to ${quotation.vendor.companyName} — ${po.code} drafted`, "QUOTATION_AWARDED");

    if (quotation.rfq?.requestId) {
      await this.requests.advance(user.orgId, quotation.rfq.requestId, "ORDERED");
    }

    return { quotation: await this.get(user, id), purchaseOrder: po };
  }

  // ─── Comparison ─────────────────────────────────────────────────────────

  /**
   * Normalises line items across every quotation on an RFQ so they can be read
   * side by side. Lines are keyed by material id where present, else by a
   * normalised description — vendors rarely describe the same item identically,
   * so exact text matching alone would scatter one item across several rows.
   */
  async comparison(user: AuthContext, rfqId: string): Promise<ComparisonResult> {
    const rfq = await this.prisma.rfq.findFirst({ where: { id: rfqId, orgId: user.orgId } });
    if (!rfq) throw new NotFoundException({ code: "NOT_FOUND", message: "RFQ not found" });
    await this.access.assertMember(user, rfq.projectId);

    const quotations = await this.prisma.quotation.findMany({
      where: { rfqId, deletedAt: null, status: { not: "DRAFT" } },
      include: { vendor: { select: { id: true, companyName: true } }, items: true },
      orderBy: { totalAmount: "asc" },
    });

    const rowsByKey = new Map<string, ComparisonRow>();

    for (const quotation of quotations) {
      for (const item of quotation.items) {
        const key = item.materialId ?? normaliseDescription(item.description);
        const row =
          rowsByKey.get(key) ??
          ({ key, description: item.description, unit: item.unit, quantity: item.quantity.toFixed(2), cells: [] } as ComparisonRow);

        row.cells.push({
          quotationId: quotation.id,
          vendorId: quotation.vendorId,
          vendorName: quotation.vendor.companyName,
          unitPrice: item.unitPrice.toFixed(2),
          lineTotal: item.lineTotal.toFixed(2),
          leadTimeDays: item.leadTimeDays,
          isLowest: false,
        });
        rowsByKey.set(key, row);
      }
    }

    const rows = [...rowsByKey.values()];
    for (const row of rows) {
      const lowest = Math.min(...row.cells.map((c) => Number(c.unitPrice)));
      for (const cell of row.cells) cell.isLowest = Number(cell.unitPrice) === lowest;
    }

    const lowestOverall = quotations.length > 0 ? Math.min(...quotations.map((q) => Number(q.totalAmount))) : 0;

    return {
      rfqId,
      currency: quotations[0]?.currency ?? "LKR",
      rows,
      totals: quotations.map((q) => ({
        quotationId: q.id,
        vendorId: q.vendorId,
        vendorName: q.vendor.companyName,
        status: q.status,
        totalAmount: q.totalAmount.toFixed(2),
        isLowestOverall: Number(q.totalAmount) === lowestOverall,
        validUntil: q.validUntil ? q.validUntil.toISOString() : null,
      })),
    };
  }

  /** Nightly sweep — a quotation past its validity date can no longer be awarded. */
  async expireStale(orgId: string): Promise<number> {
    const result = await this.prisma.quotation.updateMany({
      where: { orgId, deletedAt: null, status: { in: ["SUBMITTED", "UNDER_REVIEW", "SHORTLISTED"] }, validUntil: { lt: new Date() } },
      data: { status: "EXPIRED" },
    });
    return result.count;
  }

  // ─── Helpers ────────────────────────────────────────────────────────────

  private async resolveProjectId(user: AuthContext, input: CreateQuotationInput): Promise<string> {
    if (input.projectId) return input.projectId;
    if (input.rfqId) {
      const rfq = await this.prisma.rfq.findFirst({ where: { id: input.rfqId, orgId: user.orgId }, select: { projectId: true } });
      if (rfq) return rfq.projectId;
    }
    throw new BadRequestException({ code: "VALIDATION_ERROR", message: "A quotation needs either a projectId or an rfqId" });
  }

  private async notifyReviewers(user: AuthContext, projectId: string, quotationId: string, body: string, type: "QUOTATION_RECEIVED" | "QUOTATION_AWARDED" = "QUOTATION_RECEIVED") {
    const [members, procurement] = await Promise.all([
      this.prisma.projectMember.findMany({ where: { projectId, leftAt: null, projectRole: "MANAGER" }, select: { userId: true } }),
      this.prisma.user.findMany({ where: { orgId: user.orgId, status: "ACTIVE", role: { key: "PROCUREMENT" } }, select: { id: true } }),
    ]);

    await this.notifications.dispatch({
      orgId: user.orgId,
      type,
      recipients: [...members.map((m) => m.userId), ...procurement.map((p) => p.id)].filter((id) => id !== user.sub),
      title: type === "QUOTATION_AWARDED" ? "Quotation awarded" : "Quotation received",
      body,
      entityType: "Quotation",
      entityId: quotationId,
      actionUrl: `/quotations/${quotationId}`,
    });
  }
}

function priceLine(item: QuotationItemInput) {
  const quantity = new Prisma.Decimal(item.quantity);
  const unitPrice = new Prisma.Decimal(item.unitPrice);
  return {
    materialId: item.materialId ?? null,
    specialItemId: item.specialItemId ?? null,
    description: item.description,
    quantity,
    unit: item.unit as never,
    unitPrice,
    taxRatePct: new Prisma.Decimal(item.taxRatePct),
    lineTotal: quantity.mul(unitPrice),
    leadTimeDays: item.leadTimeDays ?? null,
    remarks: item.remarks ?? null,
  };
}

function sumLines(lines: ReturnType<typeof priceLine>[], discountAmount: number) {
  const subtotal = lines.reduce((sum, l) => sum.add(l.lineTotal), new Prisma.Decimal(0));
  const taxAmount = lines.reduce((sum, l) => sum.add(l.lineTotal.mul(l.taxRatePct).div(100)), new Prisma.Decimal(0));
  const discount = new Prisma.Decimal(discountAmount);
  return { subtotal, taxAmount, totalAmount: subtotal.add(taxAmount).sub(discount) };
}

function normaliseDescription(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
