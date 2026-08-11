import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { CodeService } from "../../common/services/code.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { MailService } from "../../infra/mail/mail.service";
import { rfqInvitationMail } from "../../infra/mail/templates";
import { AuditService } from "../audit/audit.service";
import { QuotationsService } from "../quotations/quotations.service";
import { MaterialRequestsService } from "../material-requests/material-requests.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { AwardRfqInput, CreateRfqInput, InviteRfqVendorsInput } from "@nexusbuild/contracts";

const rfqInclude = {
  project: { select: { id: true, name: true, code: true } },
  request: {
    select: {
      id: true,
      code: true,
      title: true,
      currency: true,
      items: {
        select: {
          quantity: true,
          unit: true,
          descriptionOverride: true,
          material: { select: { id: true, name: true } },
          specialItem: { select: { id: true, name: true } },
        },
      },
    },
  },
  vendors: { include: { vendor: { select: { id: true, code: true, companyName: true, email: true, status: true, rating: true } } } },
  quotations: {
    where: { deletedAt: null },
    include: { vendor: { select: { id: true, companyName: true } } },
    orderBy: { totalAmount: "asc" },
  },
} satisfies Prisma.RfqInclude;

@Injectable()
export class RfqService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: CodeService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly quotations: QuotationsService,
    private readonly requests: MaterialRequestsService,
  ) {}

  async list(user: AuthContext, params: { page: number; limit: number; projectId?: string; status?: string; q?: string }) {
    const scope = await this.access.projectFilter(user);
    const where: Prisma.RfqWhereInput = {
      orgId: user.orgId,
      ...scope,
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.status ? { status: params.status as never } : {}),
      ...(params.q ? { OR: [{ title: { contains: params.q, mode: "insensitive" } }, { code: { contains: params.q, mode: "insensitive" } }] } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.rfq.findMany({ where, include: rfqInclude, orderBy: { createdAt: "desc" }, skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.rfq.count({ where }),
    ]);
    return { data, meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  async get(user: AuthContext, id: string) {
    const rfq = await this.prisma.rfq.findFirst({ where: { id, orgId: user.orgId }, include: rfqInclude });
    if (!rfq) throw new NotFoundException({ code: "NOT_FOUND", message: "RFQ not found" });
    await this.access.assertMember(user, rfq.projectId);
    return rfq;
  }

  /**
   * Usually raised straight off an approved material request, which supplies
   * the scope and the line items the vendors are quoting against.
   */
  async create(user: AuthContext, input: CreateRfqInput) {
    const { projectId, requestId } = await this.resolveSource(user, input);
    await this.access.requireProject(user, projectId);
    await this.assertVendorsUsable(user, input.vendorIds);

    const code = await this.codes.nextYearly(user.orgId, "RFQ");
    const rfq = await this.prisma.rfq.create({
      data: {
        orgId: user.orgId,
        projectId,
        requestId,
        code,
        title: input.title,
        scope: input.scope,
        terms: input.terms,
        dueAt: input.dueAt,
        vendors: { createMany: { data: input.vendorIds.map((vendorId) => ({ vendorId })) } },
      },
      include: rfqInclude,
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "Rfq", entityId: rfq.id, summary: `Created RFQ ${code} — ${rfq.title}` });
    return rfq;
  }

  async inviteVendors(user: AuthContext, id: string, input: InviteRfqVendorsInput) {
    const rfq = await this.get(user, id);
    if (["CLOSED", "AWARDED", "CANCELLED"].includes(rfq.status)) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: `Cannot invite vendors to a ${rfq.status.toLowerCase()} RFQ` });
    }
    await this.assertVendorsUsable(user, input.vendorIds);

    const alreadyInvited = new Set(rfq.vendors.map((v) => v.vendorId));
    const toInvite = input.vendorIds.filter((v) => !alreadyInvited.has(v));
    if (toInvite.length > 0) {
      await this.prisma.rfqVendor.createMany({ data: toInvite.map((vendorId) => ({ rfqId: id, vendorId })) });
    }

    // An RFQ already out to the market emails the newly added vendors immediately.
    if (rfq.status === "SENT" && toInvite.length > 0) {
      await this.emailVendors(user, id, toInvite);
    }
    return this.get(user, id);
  }

  async removeVendor(user: AuthContext, id: string, vendorId: string) {
    const rfq = await this.get(user, id);
    if (rfq.status !== "DRAFT") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Vendors can only be removed while the RFQ is a draft" });
    await this.prisma.rfqVendor.deleteMany({ where: { rfqId: id, vendorId } });
    return this.get(user, id);
  }

  /** DRAFT → SENT. Emails every invited vendor the scope and line items. */
  async send(user: AuthContext, id: string) {
    const rfq = await this.get(user, id);
    if (rfq.status !== "DRAFT") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "This RFQ has already been sent" });
    if (rfq.vendors.length === 0) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Invite at least one vendor before sending" });

    await this.prisma.rfq.update({ where: { id }, data: { status: "SENT", issuedAt: new Date() } });
    await this.emailVendors(user, id, rfq.vendors.map((v) => v.vendorId));

    if (rfq.requestId) await this.requests.advance(user.orgId, rfq.requestId, "RFQ_ISSUED");

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "Rfq", entityId: id, summary: `Sent RFQ ${rfq.code} to ${rfq.vendors.length} vendor(s)` });
    return this.get(user, id);
  }

  async close(user: AuthContext, id: string) {
    const rfq = await this.get(user, id);
    if (rfq.status !== "SENT") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Only an open RFQ can be closed" });
    await this.prisma.rfq.update({ where: { id }, data: { status: "CLOSED", closedAt: new Date() } });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "Rfq", entityId: id, summary: `Closed RFQ ${rfq.code}` });
    return this.get(user, id);
  }

  async cancel(user: AuthContext, id: string) {
    const rfq = await this.get(user, id);
    if (rfq.status === "AWARDED") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "An awarded RFQ cannot be cancelled" });
    await this.prisma.rfq.update({ where: { id }, data: { status: "CANCELLED", closedAt: new Date() } });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "STATUS_CHANGED", entityType: "Rfq", entityId: id, summary: `Cancelled RFQ ${rfq.code}` });
    return this.get(user, id);
  }

  comparison(user: AuthContext, id: string) {
    return this.quotations.comparison(user, id);
  }

  async award(user: AuthContext, id: string, input: AwardRfqInput) {
    const rfq = await this.get(user, id);
    const quotation = rfq.quotations.find((q) => q.id === input.quotationId);
    if (!quotation) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "That quotation does not belong to this RFQ" });
    return this.quotations.award(user, input.quotationId);
  }

  // ─── Helpers ────────────────────────────────────────────────────────────

  private async resolveSource(user: AuthContext, input: CreateRfqInput): Promise<{ projectId: string; requestId?: string }> {
    if (input.requestId) {
      const request = await this.prisma.materialRequest.findFirst({ where: { id: input.requestId, orgId: user.orgId, deletedAt: null } });
      if (!request) throw new NotFoundException({ code: "NOT_FOUND", message: "Material request not found" });
      if (request.status !== "APPROVED" && request.status !== "RFQ_ISSUED") {
        throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Only an approved material request can go out to RFQ" });
      }
      return { projectId: request.projectId, requestId: request.id };
    }
    if (input.projectId) return { projectId: input.projectId };
    throw new BadRequestException({ code: "VALIDATION_ERROR", message: "An RFQ needs either a projectId or a requestId" });
  }

  private async assertVendorsUsable(user: AuthContext, vendorIds: string[]) {
    if (vendorIds.length === 0) return;
    const vendors = await this.prisma.vendor.findMany({ where: { id: { in: vendorIds }, orgId: user.orgId, deletedAt: null }, select: { id: true, companyName: true, status: true } });
    if (vendors.length !== new Set(vendorIds).size) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "One or more vendors do not exist" });

    const blacklisted = vendors.filter((v) => v.status === "BLACKLISTED");
    if (blacklisted.length > 0) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: `Blacklisted vendor(s): ${blacklisted.map((v) => v.companyName).join(", ")}` });
    }
  }

  private async emailVendors(user: AuthContext, rfqId: string, vendorIds: string[]) {
    const rfq = await this.prisma.rfq.findUniqueOrThrow({ where: { id: rfqId }, include: rfqInclude });
    const org = await this.prisma.organisation.findUnique({ where: { id: user.orgId } });

    const items = (rfq.request?.items ?? []).map((item) => ({
      description: item.descriptionOverride ?? item.material?.name ?? item.specialItem?.name ?? "Item",
      quantity: item.quantity.toFixed(2),
      unit: item.unit as string,
    }));

    for (const invite of rfq.vendors) {
      if (!vendorIds.includes(invite.vendorId) || !invite.vendor.email) continue;
      await this.mail.send(
        invite.vendor.email,
        rfqInvitationMail({
          orgName: org?.name ?? "NEXUS BUILD",
          rfqCode: rfq.code,
          title: rfq.title,
          scope: rfq.scope,
          dueAt: rfq.dueAt?.toDateString() ?? null,
          terms: rfq.terms,
          items,
        }),
      );
    }
  }
}
