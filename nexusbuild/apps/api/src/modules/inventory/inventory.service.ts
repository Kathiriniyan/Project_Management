import { BadRequestException, Injectable } from "@nestjs/common";
import { MovementType, Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { AuditService } from "../audit/audit.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { CreateInventoryMovementInput } from "@nexusbuild/contracts";

/** IN-like movements add to the balance, the rest subtract. */
const ADDITIVE: MovementType[] = ["IN", "RETURN"];

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
  ) {}

  async listForProject(user: AuthContext, projectId: string) {
    await this.access.requireProject(user, projectId);
    return this.prisma.inventoryItem.findMany({
      where: { projectId },
      include: { material: { select: { id: true, name: true, sku: true, unit: true, unitPrice: true, currency: true, reorderLevel: true } } },
      orderBy: { material: { name: "asc" } },
    });
  }

  async movements(user: AuthContext, projectId: string, params: { materialId?: string; limit: number }) {
    await this.access.requireProject(user, projectId);
    return this.prisma.inventoryMovement.findMany({
      where: { inventoryItem: { projectId, ...(params.materialId ? { materialId: params.materialId } : {}) } },
      include: { inventoryItem: { include: { material: { select: { id: true, name: true, unit: true } } } } },
      orderBy: { createdAt: "desc" },
      take: params.limit,
    });
  }

  /**
   * The single write path for stock. Balance is never edited directly — it is
   * derived from the movement being written, inside the same transaction, so
   * `balanceAfter` on the latest movement always equals the item's quantity.
   */
  async record(
    tx: Prisma.TransactionClient,
    params: {
      projectId: string;
      materialId: string;
      type: MovementType;
      quantity: number | Prisma.Decimal;
      storeLocation?: string | null;
      referenceType?: string;
      referenceId?: string;
      notes?: string;
      performedById: string;
    },
  ) {
    const quantity = new Prisma.Decimal(params.quantity);
    if (quantity.lte(0)) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Movement quantity must be greater than zero" });

    const storeLocation = params.storeLocation ?? null;
    const item =
      (await tx.inventoryItem.findFirst({ where: { projectId: params.projectId, materialId: params.materialId, storeLocation } })) ??
      (await tx.inventoryItem.create({ data: { projectId: params.projectId, materialId: params.materialId, storeLocation, quantity: new Prisma.Decimal(0) } }));

    const delta = ADDITIVE.includes(params.type) ? quantity : quantity.negated();
    const balanceAfter = item.quantity.add(delta);

    if (balanceAfter.lt(0)) {
      throw new BadRequestException({
        code: "INSUFFICIENT_STOCK",
        message: `Only ${item.quantity.toFixed(2)} in stock — cannot issue ${quantity.toFixed(2)}`,
      });
    }

    await tx.inventoryItem.update({ where: { id: item.id }, data: { quantity: balanceAfter } });
    return tx.inventoryMovement.create({
      data: {
        inventoryItemId: item.id,
        type: params.type,
        quantity,
        balanceAfter,
        referenceType: params.referenceType,
        referenceId: params.referenceId,
        notes: params.notes,
        performedById: params.performedById,
      },
    });
  }

  /** Manual OUT / ADJUSTMENT / WASTAGE from the project store screen. */
  async createMovement(user: AuthContext, projectId: string, input: CreateInventoryMovementInput) {
    await this.access.requireProject(user, projectId);

    const movement = await this.prisma.$transaction((tx) =>
      this.record(tx, {
        projectId,
        materialId: input.materialId,
        type: input.type,
        quantity: input.quantity,
        storeLocation: input.storeLocation,
        notes: input.notes,
        referenceType: "Manual",
        performedById: user.sub,
      }),
    );

    await this.audit.log({
      orgId: user.orgId,
      userId: user.sub,
      action: "UPDATE",
      entityType: "InventoryMovement",
      entityId: movement.id,
      summary: `${input.type} ${input.quantity} of material ${input.materialId} (balance ${movement.balanceAfter.toFixed(2)})`,
    });
    return movement;
  }

  /**
   * Integrity check surfaced on the inventory screen: every item's stored
   * balance must equal the sum of its movements. Used by the reconciliation
   * banner and by the integration test for ticket 10.7.
   */
  async reconcile(user: AuthContext, projectId: string) {
    await this.access.requireProject(user, projectId);
    const items = await this.prisma.inventoryItem.findMany({
      where: { projectId },
      include: { material: { select: { name: true } }, movements: { select: { type: true, quantity: true } } },
    });

    return items.map((item) => {
      const computed = item.movements.reduce(
        (sum, m) => (ADDITIVE.includes(m.type) ? sum.add(m.quantity) : sum.sub(m.quantity)),
        new Prisma.Decimal(0),
      );
      return {
        inventoryItemId: item.id,
        materialName: item.material.name,
        storedQuantity: item.quantity.toFixed(4),
        computedQuantity: computed.toFixed(4),
        isConsistent: item.quantity.equals(computed),
      };
    });
  }
}
