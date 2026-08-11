import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { AuditService } from "../audit/audit.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { CreateSpecialItemInput, PromoteSpecialItemInput, UpdateSpecialItemInput } from "@nexusbuild/contracts";

const specialItemInclude = {
  phase: { select: { id: true, name: true } },
  project: { select: { id: true, name: true, code: true } },
  files: { where: { deletedAt: null }, select: { id: true, originalName: true, mimeType: true, sizeBytes: true } },
  _count: { select: { requestItems: true } },
} satisfies Prisma.SpecialItemInclude;

/**
 * A SpecialItem is a product needed for exactly one project — a custom
 * curtain wall, a bespoke steel truss. It follows the same
 * RFQ → quotation → PO path as a catalog material but never pollutes the
 * shared catalog unless someone with `special_item:promote_to_catalog`
 * decides it is reusable.
 */
@Injectable()
export class SpecialItemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
  ) {}

  async listForProject(user: AuthContext, projectId: string) {
    await this.access.requireProject(user, projectId);
    return this.prisma.specialItem.findMany({ where: { projectId, deletedAt: null }, include: specialItemInclude, orderBy: { createdAt: "desc" } });
  }

  async list(user: AuthContext, params: { page: number; limit: number; q?: string }) {
    const scope = await this.access.projectFilter(user);
    const where: Prisma.SpecialItemWhereInput = {
      deletedAt: null,
      project: { orgId: user.orgId },
      ...scope,
      ...(params.q ? { OR: [{ name: { contains: params.q, mode: "insensitive" } }, { description: { contains: params.q, mode: "insensitive" } }] } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.specialItem.findMany({ where, include: specialItemInclude, orderBy: { createdAt: "desc" }, skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.specialItem.count({ where }),
    ]);
    return { data, meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  async get(user: AuthContext, id: string) {
    const item = await this.prisma.specialItem.findFirst({ where: { id, deletedAt: null, project: { orgId: user.orgId } }, include: specialItemInclude });
    if (!item) throw new NotFoundException({ code: "NOT_FOUND", message: "Special item not found" });
    await this.access.assertMember(user, item.projectId);
    return item;
  }

  async create(user: AuthContext, projectId: string, input: CreateSpecialItemInput) {
    await this.access.requireProject(user, projectId);
    const item = await this.prisma.specialItem.create({ data: { projectId, ...input }, include: specialItemInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "SpecialItem", entityId: item.id, summary: `Created special item "${item.name}"` });
    return item;
  }

  async update(user: AuthContext, id: string, input: UpdateSpecialItemInput) {
    const existing = await this.get(user, id);
    if (existing.promotedMaterialId) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "This item has been promoted to the catalog — edit the catalog material instead" });
    }
    const item = await this.prisma.specialItem.update({ where: { id }, data: input, include: specialItemInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "SpecialItem", entityId: id, summary: `Updated special item "${item.name}"` });
    return item;
  }

  async delete(user: AuthContext, id: string) {
    const item = await this.get(user, id);
    if (item._count.requestItems > 0) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "This item is referenced by a material request and cannot be deleted" });
    }
    await this.prisma.specialItem.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "DELETE", entityType: "SpecialItem", entityId: id, summary: `Deleted special item "${item.name}"` });
  }

  /** Copies the item into the shared catalog and back-links it, so the same thing is never promoted twice. */
  async promote(user: AuthContext, id: string, input: PromoteSpecialItemInput) {
    const item = await this.get(user, id);
    if (item.promotedMaterialId) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Already promoted to the catalog" });
    }

    const material = await this.prisma.$transaction(async (tx) => {
      const created = await tx.material.create({
        data: {
          orgId: user.orgId,
          name: item.name,
          description: item.description,
          specification: item.specification,
          unit: item.unit,
          sku: input.sku,
          categoryId: input.categoryId,
          vendorId: input.vendorId,
          unitPrice: new Prisma.Decimal(input.unitPrice),
        },
      });
      await tx.specialItem.update({ where: { id }, data: { promotedMaterialId: created.id } });
      return created;
    });

    await this.audit.log({
      orgId: user.orgId,
      userId: user.sub,
      action: "CREATE",
      entityType: "Material",
      entityId: material.id,
      summary: `Promoted special item "${item.name}" into the catalog`,
    });
    return material;
  }
}
