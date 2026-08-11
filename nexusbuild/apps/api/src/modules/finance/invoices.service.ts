import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { CodeService } from "../../common/services/code.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { AuditService } from "../audit/audit.service";
import { NotificationsService } from "../notifications/notifications.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { CreateInvoiceInput, InvoiceItemInput, RecordPaymentInput, UpdateInvoiceInput } from "@nexusbuild/contracts";

const invoiceInclude = {
  project: { select: { id: true, name: true, code: true } },
  vendor: { select: { id: true, code: true, companyName: true } },
  po: { select: { id: true, code: true } },
  items: true,
  payments: { orderBy: { paidOn: "desc" } },
} satisfies Prisma.InvoiceInclude;

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: CodeService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(user: AuthContext, params: { page: number; limit: number; projectId?: string; vendorId?: string; status?: string; direction?: string; overdue?: boolean }) {
    const scope = await this.access.projectFilter(user);
    const where: Prisma.InvoiceWhereInput = {
      orgId: user.orgId,
      ...scope,
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.vendorId ? { vendorId: params.vendorId } : {}),
      ...(params.status ? { status: params.status as never } : {}),
      ...(params.direction ? { direction: params.direction } : {}),
      ...(params.overdue ? { status: { in: ["SENT", "PARTIALLY_PAID", "OVERDUE"] }, dueDate: { lt: new Date() } } : {}),
    };

    const [data, total, sums] = await Promise.all([
      this.prisma.invoice.findMany({ where, include: invoiceInclude, orderBy: { dueDate: "asc" }, skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.invoice.count({ where }),
      this.prisma.invoice.aggregate({ where, _sum: { totalAmount: true, paidAmount: true } }),
    ]);

    const billed = sums._sum.totalAmount ?? new Prisma.Decimal(0);
    const paid = sums._sum.paidAmount ?? new Prisma.Decimal(0);
    return {
      data,
      meta: {
        page: params.page,
        limit: params.limit,
        total,
        totalPages: Math.ceil(total / params.limit),
        totalBilled: billed.toFixed(2),
        totalPaid: paid.toFixed(2),
        outstanding: billed.sub(paid).toFixed(2),
      },
    };
  }

  async get(user: AuthContext, id: string) {
    const invoice = await this.prisma.invoice.findFirst({ where: { id, orgId: user.orgId }, include: invoiceInclude });
    if (!invoice) throw new NotFoundException({ code: "NOT_FOUND", message: "Invoice not found" });
    await this.access.assertMember(user, invoice.projectId);
    return invoice;
  }

  async create(user: AuthContext, input: CreateInvoiceInput) {
    await this.access.requireProject(user, input.projectId);
    if (input.direction === "PAYABLE" && !input.vendorId) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "A payable invoice needs a vendor" });
    }
    if (input.dueDate < input.issueDate) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Due date cannot precede the issue date" });
    }

    const lines = input.items.map(priceLine);
    const totals = sumLines(lines);
    const code = await this.codes.nextYearly(user.orgId, "INV");

    const invoice = await this.prisma.invoice.create({
      data: {
        orgId: user.orgId,
        projectId: input.projectId,
        direction: input.direction,
        vendorId: input.vendorId,
        clientName: input.clientName,
        poId: input.poId,
        code,
        issueDate: input.issueDate,
        dueDate: input.dueDate,
        currency: input.currency,
        notes: input.notes,
        ...totals,
        items: { createMany: { data: lines } },
      },
      include: invoiceInclude,
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "Invoice", entityId: invoice.id, summary: `Created ${input.direction.toLowerCase()} invoice ${code}` });
    return invoice;
  }

  async update(user: AuthContext, id: string, input: UpdateInvoiceInput) {
    const invoice = await this.get(user, id);
    if (invoice.status !== "DRAFT") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Only a draft invoice can be edited" });

    const { items, ...rest } = input;
    const updated = await this.prisma.$transaction(async (tx) => {
      if (items) {
        const lines = items.map(priceLine);
        await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
        await tx.invoiceItem.createMany({ data: lines.map((l) => ({ ...l, invoiceId: id })) });
        return tx.invoice.update({ where: { id }, data: { ...rest, ...sumLines(lines) }, include: invoiceInclude });
      }
      return tx.invoice.update({ where: { id }, data: rest, include: invoiceInclude });
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Invoice", entityId: id, summary: `Updated invoice ${invoice.code}` });
    return updated;
  }

  async send(user: AuthContext, id: string) {
    const invoice = await this.get(user, id);
    if (invoice.status !== "DRAFT") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "This invoice has already been sent" });
    const updated = await this.prisma.invoice.update({ where: { id }, data: { status: "SENT" }, include: invoiceInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "Invoice", entityId: id, summary: `Sent invoice ${invoice.code}` });
    return updated;
  }

  async void(user: AuthContext, id: string) {
    const invoice = await this.get(user, id);
    if (invoice.payments.length > 0) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "An invoice with payments recorded cannot be voided" });
    const updated = await this.prisma.invoice.update({ where: { id }, data: { status: "VOID" }, include: invoiceInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "Invoice", entityId: id, summary: `Voided invoice ${invoice.code}` });
    return updated;
  }

  /** Status follows the money: any payment → PARTIALLY_PAID, full settlement → PAID. */
  async recordPayment(user: AuthContext, id: string, input: RecordPaymentInput) {
    const invoice = await this.get(user, id);
    if (["DRAFT", "VOID"].includes(invoice.status)) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: `Cannot pay a ${invoice.status.toLowerCase()} invoice` });
    }

    const amount = new Prisma.Decimal(input.amount);
    const outstanding = invoice.totalAmount.sub(invoice.paidAmount);
    if (amount.gt(outstanding)) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: `Only ${invoice.currency} ${outstanding.toFixed(2)} is outstanding` });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({ data: { invoiceId: id, ...input, amount, recordedById: user.sub } });
      const paidAmount = invoice.paidAmount.add(amount);
      const status = paidAmount.gte(invoice.totalAmount) ? "PAID" : "PARTIALLY_PAID";
      await tx.invoice.update({ where: { id }, data: { paidAmount, status } });
      return payment;
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Invoice", entityId: id, summary: `Recorded payment ${invoice.currency} ${amount.toFixed(2)} against ${invoice.code}` });
    await this.notifications.dispatch({
      orgId: user.orgId,
      type: "PAYMENT_RECORDED",
      recipients: (await this.prisma.projectMember.findMany({ where: { projectId: invoice.projectId, leftAt: null, projectRole: "MANAGER" }, select: { userId: true } })).map((m) => m.userId),
      title: "Payment recorded",
      body: `${invoice.currency} ${amount.toFixed(2)} against ${invoice.code}`,
      entityType: "Invoice",
      entityId: id,
      actionUrl: `/invoices/${id}`,
    });
    return result;
  }

  /**
   * Nightly: anything past its due date with money still owing flips to
   * OVERDUE, and the responsible managers get told once.
   */
  async flagOverdue(orgId: string): Promise<number> {
    const due = await this.prisma.invoice.findMany({
      where: { orgId, status: { in: ["SENT", "PARTIALLY_PAID"] }, dueDate: { lt: new Date() } },
      select: { id: true, code: true, projectId: true, currency: true, totalAmount: true, paidAmount: true },
    });
    if (due.length === 0) return 0;

    await this.prisma.invoice.updateMany({ where: { id: { in: due.map((i) => i.id) } }, data: { status: "OVERDUE" } });

    for (const invoice of due) {
      const managers = await this.prisma.projectMember.findMany({ where: { projectId: invoice.projectId, leftAt: null, projectRole: "MANAGER" }, select: { userId: true } });
      await this.notifications.dispatch({
        orgId,
        type: "INVOICE_DUE",
        recipients: managers.map((m) => m.userId),
        title: "Invoice overdue",
        body: `${invoice.code} — ${invoice.currency} ${invoice.totalAmount.sub(invoice.paidAmount).toFixed(2)} outstanding`,
        entityType: "Invoice",
        entityId: invoice.id,
        actionUrl: `/invoices/${invoice.id}`,
        priority: "HIGH",
      });
    }
    return due.length;
  }
}

function priceLine(item: InvoiceItemInput) {
  const quantity = new Prisma.Decimal(item.quantity);
  const unitPrice = new Prisma.Decimal(item.unitPrice);
  return {
    description: item.description,
    quantity,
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
