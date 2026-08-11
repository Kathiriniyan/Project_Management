import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { CodeService } from "../../common/services/code.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { assertTransition } from "../../common/state-machine";
import { MailService } from "../../infra/mail/mail.service";
import { purchaseOrderIssuedMail } from "../../infra/mail/templates";
import { AuditService } from "../audit/audit.service";
import { NotificationsService } from "../notifications/notifications.service";
import { InventoryService } from "../inventory/inventory.service";
import { MaterialRequestsService } from "../material-requests/material-requests.service";
import { PURCHASE_ORDER_TRANSITIONS, type PurchaseOrderStatus } from "./po-transitions";
import { renderPurchaseOrderHtml } from "./po-document";
import type { AuthContext } from "../../common/types/auth-context";
import type { CancelPurchaseOrderInput, CreateGoodsReceiptInput, CreatePurchaseOrderInput, PurchaseOrderItemInput, UpdatePurchaseOrderInput } from "@nexusbuild/contracts";

const poInclude = {
  project: { select: { id: true, name: true, code: true } },
  vendor: { select: { id: true, code: true, companyName: true, email: true, contactPerson: true, addressLine1: true, city: true } },
  quotation: { select: { id: true, code: true, rfqId: true } },
  items: { include: { material: { select: { id: true, name: true, sku: true } } } },
  receipts: { include: { items: true }, orderBy: { receivedAt: "desc" } },
} satisfies Prisma.PurchaseOrderInclude;

@Injectable()
export class PurchaseOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: CodeService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
    private readonly inventory: InventoryService,
    private readonly requests: MaterialRequestsService,
  ) {}

  // ─── Reads ──────────────────────────────────────────────────────────────

  async list(user: AuthContext, params: { page: number; limit: number; projectId?: string; vendorId?: string; status?: string; q?: string }) {
    const scope = await this.access.projectFilter(user);
    const where: Prisma.PurchaseOrderWhereInput = {
      orgId: user.orgId,
      ...scope,
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.vendorId ? { vendorId: params.vendorId } : {}),
      ...(params.status ? { status: params.status as never } : {}),
      ...(params.q ? { code: { contains: params.q, mode: "insensitive" } } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.purchaseOrder.findMany({ where, include: poInclude, orderBy: { createdAt: "desc" }, skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.purchaseOrder.count({ where }),
    ]);
    return { data, meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  async get(user: AuthContext, id: string) {
    const po = await this.prisma.purchaseOrder.findFirst({ where: { id, orgId: user.orgId }, include: poInclude });
    if (!po) throw new NotFoundException({ code: "NOT_FOUND", message: "Purchase order not found" });
    await this.access.assertMember(user, po.projectId);
    return po;
  }

  /** Print-ready HTML — the browser's own print-to-PDF produces the vendor copy. */
  async document(user: AuthContext, id: string): Promise<string> {
    const po = await this.get(user, id);
    const org = await this.prisma.organisation.findUnique({ where: { id: user.orgId } });
    return renderPurchaseOrderHtml(po, org?.name ?? "NEXUS BUILD");
  }

  // ─── Writes ─────────────────────────────────────────────────────────────

  async create(user: AuthContext, input: CreatePurchaseOrderInput) {
    await this.access.requireProject(user, input.projectId);
    await this.assertVendorUsable(user, input.vendorId);

    const lines = input.items.map(priceLine);
    const totals = sumLines(lines);
    const code = await this.codes.nextYearly(user.orgId, "PO");

    const po = await this.prisma.purchaseOrder.create({
      data: {
        orgId: user.orgId,
        projectId: input.projectId,
        vendorId: input.vendorId,
        quotationId: input.quotationId,
        code,
        expectedDeliveryDate: input.expectedDeliveryDate,
        deliveryAddress: input.deliveryAddress,
        paymentTerms: input.paymentTerms,
        currency: input.currency,
        notes: input.notes,
        ...totals,
        items: { createMany: { data: lines } },
      },
      include: poInclude,
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "PurchaseOrder", entityId: po.id, summary: `Created ${code} for ${po.vendor.companyName}` });
    return po;
  }

  /** Used by QuotationsService on award — creates the draft PO from the winning quotation's lines. */
  async createFromQuotation(user: AuthContext, quotationId: string) {
    const quotation = await this.prisma.quotation.findFirst({
      where: { id: quotationId, orgId: user.orgId, deletedAt: null },
      include: { items: true, vendor: { select: { id: true, paymentTerms: true } }, rfq: { select: { id: true } } },
    });
    if (!quotation) throw new NotFoundException({ code: "NOT_FOUND", message: "Quotation not found" });

    const code = await this.codes.nextYearly(user.orgId, "PO");
    const lines = quotation.items.map((item) => ({
      materialId: item.materialId,
      description: item.description,
      quantity: item.quantity,
      unit: item.unit,
      unitPrice: item.unitPrice,
      taxRatePct: item.taxRatePct,
      lineTotal: item.lineTotal,
    }));

    return this.prisma.purchaseOrder.create({
      data: {
        orgId: user.orgId,
        projectId: quotation.projectId,
        vendorId: quotation.vendorId,
        quotationId: quotation.id,
        code,
        currency: quotation.currency,
        paymentTerms: quotation.paymentTerms ?? quotation.vendor.paymentTerms,
        subtotal: quotation.subtotal,
        taxAmount: quotation.taxAmount,
        totalAmount: quotation.totalAmount,
        items: { createMany: { data: lines } },
      },
      include: poInclude,
    });
  }

  async update(user: AuthContext, id: string, input: UpdatePurchaseOrderInput) {
    const po = await this.get(user, id);
    if (po.status !== "DRAFT") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Only a draft purchase order can be edited" });

    const { items, ...rest } = input;
    const updated = await this.prisma.$transaction(async (tx) => {
      if (items) {
        const lines = items.map(priceLine);
        await tx.purchaseOrderItem.deleteMany({ where: { poId: id } });
        await tx.purchaseOrderItem.createMany({ data: lines.map((l) => ({ ...l, poId: id })) });
        return tx.purchaseOrder.update({ where: { id }, data: { ...rest, ...sumLines(lines) }, include: poInclude });
      }
      return tx.purchaseOrder.update({ where: { id }, data: rest, include: poInclude });
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "PurchaseOrder", entityId: id, summary: `Updated ${po.code}` });
    return updated;
  }

  /**
   * DRAFT → ISSUED. Emails the vendor, books the committed cost against the
   * project, and pushes the originating material request to ORDERED.
   */
  async issue(user: AuthContext, id: string) {
    const po = await this.get(user, id);
    assertTransition(PURCHASE_ORDER_TRANSITIONS, po.status as PurchaseOrderStatus, "ISSUED");
    if (po.items.length === 0) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Cannot issue a purchase order with no lines" });

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.purchaseOrder.update({ where: { id }, data: { status: "ISSUED", issuedAt: new Date(), issuedById: user.sub }, include: poInclude });

      // Committed cost — the project's actual spend line for this order.
      await tx.costEntry.create({
        data: {
          projectId: po.projectId,
          category: "Procurement",
          description: `Purchase order ${po.code} — ${po.vendor.companyName}`,
          amount: po.totalAmount,
          currency: po.currency,
          incurredOn: new Date(),
          sourceType: "PurchaseOrder",
          sourceId: po.id,
        },
      });
      return row;
    });

    if (po.vendor.email) {
      const appUrl = process.env.APP_URL ?? "http://localhost:3000";
      const org = await this.prisma.organisation.findUnique({ where: { id: user.orgId } });
      await this.mail.send(
        po.vendor.email,
        purchaseOrderIssuedMail({
          orgName: org?.name ?? "NEXUS BUILD",
          poCode: po.code,
          vendorName: po.vendor.companyName,
          totalAmount: po.totalAmount.toFixed(2),
          currency: po.currency,
          expectedDeliveryDate: po.expectedDeliveryDate?.toDateString() ?? null,
          deliveryAddress: po.deliveryAddress,
          paymentTerms: po.paymentTerms,
          viewUrl: `${appUrl}/purchase-orders/${po.id}`,
          items: po.items.map((i) => ({ description: i.description, quantity: i.quantity.toFixed(2), unit: i.unit, unitPrice: i.unitPrice.toFixed(2) })),
        }),
      );
    }

    const requestId = await this.linkedRequest(po.id);
    if (requestId) await this.requests.advance(user.orgId, requestId, "ORDERED");

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "PurchaseOrder", entityId: id, summary: `Issued ${po.code} to ${po.vendor.companyName}` });
    await this.notifyProjectTeam(user, po.projectId, "PO_ISSUED", "Purchase order issued", `${po.code} issued to ${po.vendor.companyName}`, id, `/purchase-orders/${id}`);
    return updated;
  }

  async acknowledge(user: AuthContext, id: string) {
    const po = await this.get(user, id);
    assertTransition(PURCHASE_ORDER_TRANSITIONS, po.status as PurchaseOrderStatus, "ACKNOWLEDGED");
    const updated = await this.prisma.purchaseOrder.update({ where: { id }, data: { status: "ACKNOWLEDGED" }, include: poInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "PurchaseOrder", entityId: id, summary: `${po.code} acknowledged by vendor` });
    return updated;
  }

  async cancel(user: AuthContext, id: string, input: CancelPurchaseOrderInput) {
    const po = await this.get(user, id);
    assertTransition(PURCHASE_ORDER_TRANSITIONS, po.status as PurchaseOrderStatus, "CANCELLED");

    const updated = await this.prisma.$transaction(async (tx) => {
      // Reverse the committed cost so budget-vs-actual doesn't count a dead order.
      await tx.costEntry.deleteMany({ where: { sourceType: "PurchaseOrder", sourceId: id } });
      return tx.purchaseOrder.update({ where: { id }, data: { status: "CANCELLED", notes: [po.notes, `Cancelled: ${input.reason}`].filter(Boolean).join("\n") }, include: poInclude });
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "PurchaseOrder", entityId: id, summary: `Cancelled ${po.code} — ${input.reason}` });
    return updated;
  }

  async close(user: AuthContext, id: string) {
    const po = await this.get(user, id);
    assertTransition(PURCHASE_ORDER_TRANSITIONS, po.status as PurchaseOrderStatus, "CLOSED");
    const updated = await this.prisma.purchaseOrder.update({ where: { id }, data: { status: "CLOSED" }, include: poInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "PurchaseOrder", entityId: id, summary: `Closed ${po.code}` });
    return updated;
  }

  // ─── Goods receipt ──────────────────────────────────────────────────────

  async listReceipts(user: AuthContext, poId: string) {
    await this.get(user, poId);
    return this.prisma.goodsReceipt.findMany({ where: { poId }, include: { items: { include: { poItem: true } } }, orderBy: { receivedAt: "desc" } });
  }

  /**
   * Partial deliveries are the norm on site, so a receipt covers whatever
   * turned up. Accepted quantities flow straight into the project store; the
   * PO status is derived from the running received totals rather than typed in.
   */
  async receive(user: AuthContext, poId: string, input: CreateGoodsReceiptInput) {
    const po = await this.get(user, poId);
    if (!["ISSUED", "ACKNOWLEDGED", "PARTIALLY_RECEIVED"].includes(po.status)) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: `Cannot receive against a ${po.status} purchase order` });
    }

    const itemsById = new Map(po.items.map((i) => [i.id, i]));
    for (const line of input.items) {
      const poItem = itemsById.get(line.poItemId);
      if (!poItem) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Receipt line does not belong to this purchase order" });

      const outstanding = poItem.quantity.sub(poItem.receivedQty);
      if (new Prisma.Decimal(line.receivedQty).gt(outstanding)) {
        throw new BadRequestException({
          code: "VALIDATION_ERROR",
          message: `"${poItem.description}": only ${outstanding.toFixed(2)} ${poItem.unit} still outstanding`,
        });
      }
    }

    const code = await this.codes.nextYearly(user.orgId, "GRN");

    const receipt = await this.prisma.$transaction(async (tx) => {
      const created = await tx.goodsReceipt.create({
        data: {
          poId,
          projectId: po.projectId,
          code,
          receivedAt: input.receivedAt,
          receivedById: user.sub,
          deliveryNoteNo: input.deliveryNoteNo,
          vehicleNo: input.vehicleNo,
          remarks: input.remarks,
          status: input.items.some((i) => i.rejectedQty > 0)
            ? input.items.every((i) => i.acceptedQty === 0)
              ? "REJECTED"
              : "PARTIALLY_ACCEPTED"
            : "ACCEPTED",
          items: {
            createMany: {
              data: input.items.map((i) => ({
                poItemId: i.poItemId,
                receivedQty: new Prisma.Decimal(i.receivedQty),
                acceptedQty: new Prisma.Decimal(i.acceptedQty),
                rejectedQty: new Prisma.Decimal(i.rejectedQty),
                rejectionReason: i.rejectionReason,
              })),
            },
          },
        },
        include: { items: true },
      });

      for (const line of input.items) {
        const poItem = itemsById.get(line.poItemId)!;
        await tx.purchaseOrderItem.update({
          where: { id: line.poItemId },
          data: { receivedQty: poItem.receivedQty.add(new Prisma.Decimal(line.acceptedQty)) },
        });

        // Only catalog materials have a stock balance; ad-hoc description-only
        // lines and special items are consumed straight onto the job.
        if (poItem.materialId && line.acceptedQty > 0) {
          await this.inventory.record(tx, {
            projectId: po.projectId,
            materialId: poItem.materialId,
            type: "IN",
            quantity: line.acceptedQty,
            storeLocation: input.storeLocation,
            referenceType: "GoodsReceipt",
            referenceId: created.id,
            notes: `${code} against ${po.code}`,
            performedById: user.sub,
          });
        }
      }

      const refreshed = await tx.purchaseOrderItem.findMany({ where: { poId } });
      const fullyReceived = refreshed.every((i) => i.receivedQty.gte(i.quantity));
      const anyReceived = refreshed.some((i) => i.receivedQty.gt(0));
      const nextStatus: PurchaseOrderStatus = fullyReceived ? "RECEIVED" : anyReceived ? "PARTIALLY_RECEIVED" : (po.status as PurchaseOrderStatus);

      if (nextStatus !== po.status) {
        assertTransition(PURCHASE_ORDER_TRANSITIONS, po.status as PurchaseOrderStatus, nextStatus);
        await tx.purchaseOrder.update({ where: { id: poId }, data: { status: nextStatus } });
      }
      return { ...created, nextStatus };
    });

    const requestId = await this.linkedRequest(poId);
    if (requestId) {
      await this.requests.advance(user.orgId, requestId, receipt.nextStatus === "RECEIVED" ? "DELIVERED" : "PARTIALLY_DELIVERED");
    }

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "GoodsReceipt", entityId: receipt.id, summary: `Recorded ${code} against ${po.code} (${receipt.nextStatus})` });
    await this.notifyProjectTeam(user, po.projectId, "GOODS_RECEIVED", "Goods received", `${code} recorded against ${po.code}`, receipt.id, `/purchase-orders/${poId}`);
    return receipt;
  }

  // ─── Helpers ────────────────────────────────────────────────────────────

  /** PO → quotation → RFQ → material request, when the order came out of the request chain. */
  private async linkedRequest(poId: string): Promise<string | null> {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id: poId },
      select: { quotation: { select: { rfq: { select: { requestId: true } } } } },
    });
    return po?.quotation?.rfq?.requestId ?? null;
  }

  private async assertVendorUsable(user: AuthContext, vendorId: string) {
    const vendor = await this.prisma.vendor.findFirst({ where: { id: vendorId, orgId: user.orgId, deletedAt: null } });
    if (!vendor) throw new NotFoundException({ code: "NOT_FOUND", message: "Vendor not found" });
    if (vendor.status === "BLACKLISTED") throw new BadRequestException({ code: "VALIDATION_ERROR", message: `${vendor.companyName} is blacklisted` });
  }

  private async notifyProjectTeam(user: AuthContext, projectId: string, type: "PO_ISSUED" | "GOODS_RECEIVED", title: string, body: string, entityId: string, actionUrl: string) {
    const members = await this.prisma.projectMember.findMany({
      where: { projectId, leftAt: null, projectRole: { in: ["MANAGER", "ENGINEER"] } },
      select: { userId: true },
    });
    await this.notifications.dispatch({
      orgId: user.orgId,
      type,
      recipients: members.map((m) => m.userId).filter((id) => id !== user.sub),
      title,
      body,
      entityType: type === "PO_ISSUED" ? "PurchaseOrder" : "GoodsReceipt",
      entityId,
      actionUrl,
    });
  }
}

function priceLine(item: PurchaseOrderItemInput) {
  const quantity = new Prisma.Decimal(item.quantity);
  const unitPrice = new Prisma.Decimal(item.unitPrice);
  return {
    materialId: item.materialId ?? null,
    description: item.description,
    quantity,
    unit: item.unit as never,
    unitPrice,
    taxRatePct: new Prisma.Decimal(item.taxRatePct),
    lineTotal: quantity.mul(unitPrice),
  };
}

function sumLines(lines: ReturnType<typeof priceLine>[]) {
  const subtotal = lines.reduce((sum, l) => sum.add(l.lineTotal), new Prisma.Decimal(0));
  const taxAmount = lines.reduce((sum, l) => sum.add(l.lineTotal.mul(l.taxRatePct).div(100)), new Prisma.Decimal(0));
  return { subtotal, taxAmount, totalAmount: subtotal.add(taxAmount) };
}
