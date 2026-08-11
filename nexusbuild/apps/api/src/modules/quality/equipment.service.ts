import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { CodeService } from "../../common/services/code.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { AuditService } from "../audit/audit.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { AllocateEquipmentInput, CreateEquipmentInput, ReturnEquipmentInput, UpdateEquipmentInput } from "@nexusbuild/contracts";

const equipmentInclude = {
  allocations: {
    include: { project: { select: { id: true, name: true, code: true } } },
    orderBy: { allocatedFrom: "desc" },
    take: 10,
  },
} satisfies Prisma.EquipmentInclude;

@Injectable()
export class EquipmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: CodeService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthContext, params: { page: number; limit: number; status?: string; q?: string }) {
    const where: Prisma.EquipmentWhereInput = {
      orgId: user.orgId,
      ...(params.status ? { status: params.status as never } : {}),
      ...(params.q ? { OR: [{ name: { contains: params.q, mode: "insensitive" } }, { code: { contains: params.q, mode: "insensitive" } }, { serialNo: { contains: params.q, mode: "insensitive" } }] } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.equipment.findMany({ where, include: equipmentInclude, orderBy: { name: "asc" }, skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.equipment.count({ where }),
    ]);
    return { data, meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  async get(user: AuthContext, id: string) {
    const equipment = await this.prisma.equipment.findFirst({ where: { id, orgId: user.orgId }, include: equipmentInclude });
    if (!equipment) throw new NotFoundException({ code: "NOT_FOUND", message: "Equipment not found" });
    return equipment;
  }

  async create(user: AuthContext, input: CreateEquipmentInput) {
    const code = await this.codes.nextForOrg(user.orgId, "EQP");
    const equipment = await this.prisma.equipment.create({ data: { orgId: user.orgId, code, ...input }, include: equipmentInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "Equipment", entityId: equipment.id, summary: `Added equipment ${code} — ${equipment.name}` });
    return equipment;
  }

  async update(user: AuthContext, id: string, input: UpdateEquipmentInput) {
    await this.get(user, id);
    const equipment = await this.prisma.equipment.update({ where: { id }, data: input, include: equipmentInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Equipment", entityId: id, summary: `Updated equipment ${equipment.code}` });
    return equipment;
  }

  async listForProject(user: AuthContext, projectId: string) {
    await this.access.requireProject(user, projectId);
    return this.prisma.equipmentAllocation.findMany({
      where: { projectId, returnedAt: null },
      include: { equipment: true },
      orderBy: { allocatedFrom: "desc" },
    });
  }

  /** One machine, one site at a time — an open allocation blocks a second one. */
  async allocate(user: AuthContext, id: string, input: AllocateEquipmentInput) {
    const equipment = await this.get(user, id);
    await this.access.requireProject(user, input.projectId);

    if (equipment.status === "RETIRED") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Retired equipment cannot be allocated" });
    if (equipment.status === "MAINTENANCE") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "This equipment is under maintenance" });

    const openAllocation = await this.prisma.equipmentAllocation.findFirst({ where: { equipmentId: id, returnedAt: null } });
    if (openAllocation) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "This equipment is already allocated — return it first" });

    const allocation = await this.prisma.$transaction(async (tx) => {
      const created = await tx.equipmentAllocation.create({ data: { equipmentId: id, ...input }, include: { project: { select: { id: true, name: true, code: true } } } });
      await tx.equipment.update({ where: { id }, data: { status: "ALLOCATED" } });
      return created;
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Equipment", entityId: id, summary: `Allocated ${equipment.code} to ${allocation.project.code}` });
    return allocation;
  }

  async returnEquipment(user: AuthContext, allocationId: string, input: ReturnEquipmentInput) {
    const allocation = await this.prisma.equipmentAllocation.findUnique({ where: { id: allocationId }, include: { equipment: true } });
    if (!allocation) throw new NotFoundException({ code: "NOT_FOUND", message: "Allocation not found" });
    if (allocation.equipment.orgId !== user.orgId) throw new NotFoundException({ code: "NOT_FOUND", message: "Allocation not found" });
    if (allocation.returnedAt) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "This allocation is already closed" });

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.equipmentAllocation.update({
        where: { id: allocationId },
        data: { returnedAt: input.returnedAt, hoursUsed: input.hoursUsed, notes: input.notes },
      });
      await tx.equipment.update({ where: { id: allocation.equipmentId }, data: { status: "AVAILABLE" } });

      // Hire cost lands on the project that used the machine.
      if (input.hoursUsed && allocation.equipment.hourlyRate) {
        await tx.costEntry.create({
          data: {
            projectId: allocation.projectId,
            category: "Equipment",
            description: `${allocation.equipment.code} — ${allocation.equipment.name} (${input.hoursUsed}h)`,
            amount: allocation.equipment.hourlyRate.mul(new Prisma.Decimal(input.hoursUsed)),
            incurredOn: input.returnedAt,
            sourceType: "EquipmentAllocation",
            sourceId: allocationId,
          },
        });
      }
      return row;
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Equipment", entityId: allocation.equipmentId, summary: `Returned ${allocation.equipment.code}` });
    return updated;
  }
}
