import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import type { CreateDepartmentInput, UpdateOrganisationInput } from "@nexusbuild/contracts";

@Injectable()
export class OrganisationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  get(orgId: string) {
    return this.prisma.organisation.findUniqueOrThrow({ where: { id: orgId } });
  }

  async update(orgId: string, actorId: string, input: UpdateOrganisationInput) {
    const org = await this.prisma.organisation.update({ where: { id: orgId }, data: input });
    await this.audit.log({ orgId, userId: actorId, action: "UPDATE", entityType: "Organisation", entityId: orgId, summary: "Updated organisation profile" });
    return org;
  }

  listDepartments(orgId: string) {
    return this.prisma.department.findMany({
      where: { orgId, deletedAt: null },
      include: { head: { select: { id: true, firstName: true, lastName: true } }, _count: { select: { members: true } } },
      orderBy: { name: "asc" },
    });
  }

  async createDepartment(orgId: string, actorId: string, input: CreateDepartmentInput) {
    const dept = await this.prisma.department.create({ data: { orgId, name: input.name, code: input.code, headId: input.headId } });
    await this.audit.log({ orgId, userId: actorId, action: "CREATE", entityType: "Department", entityId: dept.id, summary: `Created department ${dept.name}` });
    return dept;
  }

  async deleteDepartment(orgId: string, actorId: string, id: string) {
    const dept = await this.prisma.department.findFirst({ where: { id, orgId, deletedAt: null } });
    if (!dept) throw new NotFoundException({ code: "NOT_FOUND", message: "Department not found" });
    await this.prisma.department.delete({ where: { id } });
    await this.audit.log({ orgId, userId: actorId, action: "DELETE", entityType: "Department", entityId: id, summary: `Deleted department ${dept.name}` });
  }

  async getSetting(orgId: string, key: string) {
    const setting = await this.prisma.systemSetting.findUnique({ where: { orgId_key: { orgId, key } } });
    return setting?.value ?? null;
  }

  async setSetting(orgId: string, actorId: string, key: string, value: unknown) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const setting = await this.prisma.systemSetting.upsert({
      where: { orgId_key: { orgId, key } },
      update: { value: value as any },
      create: { orgId, key, value: value as any },
    });
    await this.audit.log({ orgId, userId: actorId, action: "UPDATE", entityType: "SystemSetting", summary: `Updated setting ${key}` });
    return setting;
  }
}
