import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { CodeService } from "../../common/services/code.service";
import { AuditService } from "../audit/audit.service";
import type { AuthContext } from "../../common/types/auth-context";
import type {
  BlacklistVendorInput,
  CreateVendorContactInput,
  CreateVendorInput,
  RateVendorInput,
  UpdateVendorInput,
} from "@nexusbuild/contracts";

const vendorInclude = {
  contacts: true,
  _count: { select: { materials: true, purchaseOrders: true, quotations: true } },
} satisfies Prisma.VendorInclude;

@Injectable()
export class VendorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: CodeService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthContext, params: { page: number; limit: number; q?: string; status?: string; category?: string }) {
    const where: Prisma.VendorWhereInput = {
      orgId: user.orgId,
      deletedAt: null,
      ...(params.status ? { status: params.status as never } : {}),
      ...(params.category ? { categories: { has: params.category } } : {}),
      ...(params.q
        ? {
            OR: [
              { companyName: { contains: params.q, mode: "insensitive" } },
              { code: { contains: params.q, mode: "insensitive" } },
              { contactPerson: { contains: params.q, mode: "insensitive" } },
              { email: { contains: params.q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.vendor.findMany({ where, include: vendorInclude, orderBy: { companyName: "asc" }, skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.vendor.count({ where }),
    ]);
    return { data, meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  async get(user: AuthContext, id: string) {
    const vendor = await this.prisma.vendor.findFirst({ where: { id, orgId: user.orgId, deletedAt: null }, include: vendorInclude });
    if (!vendor) throw new NotFoundException({ code: "NOT_FOUND", message: "Vendor not found" });
    return vendor;
  }

  async create(user: AuthContext, input: CreateVendorInput) {
    const code = await this.codes.nextForOrg(user.orgId, "VEN");
    const vendor = await this.prisma.vendor.create({
      data: { orgId: user.orgId, code, ...input },
      include: vendorInclude,
    });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "Vendor", entityId: vendor.id, summary: `Created vendor ${code} — ${vendor.companyName}` });
    return vendor;
  }

  async update(user: AuthContext, id: string, input: UpdateVendorInput) {
    const before = await this.get(user, id);
    const vendor = await this.prisma.vendor.update({ where: { id }, data: input, include: vendorInclude });
    await this.audit.log({
      orgId: user.orgId,
      userId: user.sub,
      action: "UPDATE",
      entityType: "Vendor",
      entityId: id,
      summary: `Updated vendor ${before.code}`,
      before: { status: before.status, companyName: before.companyName },
      after: { status: vendor.status, companyName: vendor.companyName },
    });
    return vendor;
  }

  async delete(user: AuthContext, id: string) {
    const vendor = await this.get(user, id);
    const openOrders = await this.prisma.purchaseOrder.count({
      where: { vendorId: id, status: { in: ["ISSUED", "ACKNOWLEDGED", "PARTIALLY_RECEIVED"] } },
    });
    if (openOrders > 0) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: `Vendor has ${openOrders} open purchase order(s) — close them first` });
    }
    await this.prisma.vendor.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "DELETE", entityType: "Vendor", entityId: id, summary: `Deleted vendor ${vendor.code}` });
  }

  async blacklist(user: AuthContext, id: string, input: BlacklistVendorInput) {
    const vendor = await this.get(user, id);
    const updated = await this.prisma.vendor.update({
      where: { id },
      data: { status: "BLACKLISTED", notes: [vendor.notes, `Blacklisted: ${input.reason}`].filter(Boolean).join("\n") },
      include: vendorInclude,
    });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "Vendor", entityId: id, summary: `Blacklisted vendor ${vendor.code} — ${input.reason}` });
    return updated;
  }

  /** Running mean, so one bad delivery doesn't erase a long history. */
  async rate(user: AuthContext, id: string, input: RateVendorInput) {
    const vendor = await this.get(user, id);
    const previousTotal = Number(vendor.rating ?? 0) * vendor.ratingCount;
    const ratingCount = vendor.ratingCount + 1;
    const rating = (previousTotal + input.score) / ratingCount;

    const updated = await this.prisma.vendor.update({
      where: { id },
      data: { rating: new Prisma.Decimal(rating.toFixed(2)), ratingCount },
      include: vendorInclude,
    });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Vendor", entityId: id, summary: `Rated vendor ${vendor.code} ${input.score}/5${input.comment ? ` — ${input.comment}` : ""}` });
    return updated;
  }

  async materials(user: AuthContext, id: string) {
    await this.get(user, id);
    return this.prisma.material.findMany({ where: { vendorId: id, deletedAt: null }, orderBy: { name: "asc" } });
  }

  async addContact(user: AuthContext, id: string, input: CreateVendorContactInput) {
    await this.get(user, id);
    if (input.isPrimary) {
      await this.prisma.vendorContact.updateMany({ where: { vendorId: id }, data: { isPrimary: false } });
    }
    return this.prisma.vendorContact.create({ data: { vendorId: id, ...input } });
  }

  async removeContact(user: AuthContext, id: string, contactId: string) {
    await this.get(user, id);
    await this.prisma.vendorContact.deleteMany({ where: { id: contactId, vendorId: id } });
  }

  /**
   * Delivery punctuality, rejection rate and spend, computed from goods
   * receipts and issued POs. Recomputed nightly into `onTimeDeliveryPct`
   * by VendorPerformanceJob; this endpoint returns it live for one vendor.
   */
  async performance(user: AuthContext, id: string) {
    const vendor = await this.get(user, id);
    const stats = await computeVendorPerformance(this.prisma, id);

    return {
      vendorId: id,
      code: vendor.code,
      companyName: vendor.companyName,
      rating: vendor.rating,
      ratingCount: vendor.ratingCount,
      ...stats,
    };
  }

  /** Nightly aggregate — writes the cached column every active vendor's list view reads. */
  async refreshAllPerformance(orgId: string): Promise<number> {
    const vendors = await this.prisma.vendor.findMany({ where: { orgId, deletedAt: null }, select: { id: true } });
    for (const vendor of vendors) {
      const stats = await computeVendorPerformance(this.prisma, vendor.id);
      await this.prisma.vendor.update({
        where: { id: vendor.id },
        data: { onTimeDeliveryPct: stats.onTimeDeliveryPct === null ? null : new Prisma.Decimal(stats.onTimeDeliveryPct.toFixed(2)) },
      });
    }
    return vendors.length;
  }
}

interface VendorPerformance {
  totalOrders: number;
  completedOrders: number;
  onTimeDeliveryPct: number | null;
  rejectionRatePct: number | null;
  totalSpend: string;
  currency: string;
  quotationsSubmitted: number;
  quotationsWon: number;
  winRatePct: number | null;
}

async function computeVendorPerformance(prisma: PrismaService, vendorId: string): Promise<VendorPerformance> {
  const orders = await prisma.purchaseOrder.findMany({
    where: { vendorId, status: { not: "CANCELLED" } },
    select: {
      id: true,
      status: true,
      totalAmount: true,
      currency: true,
      expectedDeliveryDate: true,
      receipts: { select: { receivedAt: true, items: { select: { receivedQty: true, acceptedQty: true, rejectedQty: true } } } },
    },
  });

  let onTime = 0;
  let delivered = 0;
  let received = 0;
  let rejected = 0;
  let spend = new Prisma.Decimal(0);
  let currency = "LKR";

  for (const po of orders) {
    spend = spend.add(po.totalAmount);
    currency = po.currency;

    for (const receipt of po.receipts) {
      for (const item of receipt.items) {
        received += Number(item.receivedQty);
        rejected += Number(item.rejectedQty);
      }
    }

    const isComplete = po.status === "RECEIVED" || po.status === "CLOSED";
    if (isComplete && po.receipts.length > 0) {
      delivered += 1;
      const lastReceipt = po.receipts.reduce((a, b) => (a.receivedAt > b.receivedAt ? a : b));
      if (!po.expectedDeliveryDate || lastReceipt.receivedAt <= po.expectedDeliveryDate) onTime += 1;
    }
  }

  const [quotationsSubmitted, quotationsWon] = await Promise.all([
    prisma.quotation.count({ where: { vendorId, deletedAt: null, status: { not: "DRAFT" } } }),
    prisma.quotation.count({ where: { vendorId, deletedAt: null, status: "AWARDED" } }),
  ]);

  return {
    totalOrders: orders.length,
    completedOrders: delivered,
    onTimeDeliveryPct: delivered === 0 ? null : (onTime / delivered) * 100,
    rejectionRatePct: received === 0 ? null : (rejected / received) * 100,
    totalSpend: spend.toFixed(2),
    currency,
    quotationsSubmitted,
    quotationsWon,
    winRatePct: quotationsSubmitted === 0 ? null : (quotationsWon / quotationsSubmitted) * 100,
  };
}
