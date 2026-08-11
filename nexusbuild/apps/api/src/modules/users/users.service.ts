import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import type { CreateUserInput, UpdateUserInput } from "@nexusbuild/contracts";

const userListSelect = {
  id: true,
  employeeCode: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  designation: true,
  status: true,
  mfaEnabled: true,
  lastLoginAt: true,
  joinedAt: true,
  role: { select: { id: true, key: true, name: true, colorHex: true } },
  department: { select: { id: true, name: true } },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(orgId: string, params: { page: number; limit: number; q?: string; status?: string; roleId?: string }) {
    const where: Prisma.UserWhereInput = {
      orgId,
      deletedAt: null,
      ...(params.status ? { status: params.status as never } : {}),
      ...(params.roleId ? { roleId: params.roleId } : {}),
      ...(params.q
        ? {
            OR: [
              { firstName: { contains: params.q, mode: "insensitive" } },
              { lastName: { contains: params.q, mode: "insensitive" } },
              { email: { contains: params.q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: userListSelect,
        orderBy: { firstName: "asc" },
        skip: (params.page - 1) * params.limit,
        take: params.limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return { data, meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  async get(orgId: string, id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, orgId, deletedAt: null },
      select: {
        ...userListSelect,
        emailVerifiedAt: true,
        skillTags: true,
        dailyWageRate: true,
        projectMemberships: { select: { project: { select: { id: true, name: true, code: true } }, projectRole: true } },
      },
    });
    if (!user) throw new NotFoundException({ code: "NOT_FOUND", message: "User not found" });
    return user;
  }

  async create(orgId: string, actorId: string, input: CreateUserInput) {
    const email = input.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { orgId_email: { orgId, email } } });
    if (existing) throw new ConflictException({ code: "CONFLICT", message: "A user with this email already exists" });

    const role = await this.prisma.role.findFirst({ where: { id: input.roleId, OR: [{ orgId }, { orgId: null }] } });
    if (!role) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Unknown role" });

    const user = await this.prisma.user.create({
      data: {
        orgId,
        email,
        firstName: input.firstName,
        lastName: input.lastName,
        roleId: input.roleId,
        departmentId: input.departmentId,
        phone: input.phone,
        designation: input.designation,
        employeeCode: input.employeeCode,
        status: "PENDING_INVITE",
      },
      select: userListSelect,
    });

    await this.audit.log({ orgId, userId: actorId, action: "CREATE", entityType: "User", entityId: user.id, summary: `Created user ${email}` });
    return user;
  }

  async update(orgId: string, actorId: string, id: string, input: UpdateUserInput) {
    await this.assertExists(orgId, id);
    const user = await this.prisma.user.update({ where: { id }, data: input, select: userListSelect });
    await this.audit.log({ orgId, userId: actorId, action: "UPDATE", entityType: "User", entityId: id, summary: `Updated user ${user.email}`, after: input });
    return user;
  }

  async updateStatus(orgId: string, actorId: string, id: string, status: "ACTIVE" | "SUSPENDED" | "DEACTIVATED") {
    await this.guardLastSuperAdmin(orgId, id, status === "DEACTIVATED" || status === "SUSPENDED" ? "demote" : undefined);
    const user = await this.prisma.user.update({ where: { id }, data: { status }, select: userListSelect });
    await this.audit.log({ orgId, userId: actorId, action: "STATUS_CHANGED", entityType: "User", entityId: id, summary: `${user.email} status → ${status}` });
    return user;
  }

  async updateRole(orgId: string, actorId: string, id: string, roleId: string) {
    const role = await this.prisma.role.findFirst({ where: { id: roleId, OR: [{ orgId }, { orgId: null }] } });
    if (!role) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Unknown role" });
    await this.guardLastSuperAdmin(orgId, id, role.key !== "SUPER_ADMIN" ? "demote" : undefined);

    const user = await this.prisma.user.update({ where: { id }, data: { roleId }, select: userListSelect });
    await this.audit.log({ orgId, userId: actorId, action: "PERMISSION_CHANGED", entityType: "User", entityId: id, summary: `${user.email} role → ${role.key}` });
    return user;
  }

  async deactivate(orgId: string, actorId: string, id: string) {
    return this.updateStatus(orgId, actorId, id, "DEACTIVATED");
  }

  private async assertExists(orgId: string, id: string) {
    const user = await this.prisma.user.findFirst({ where: { id, orgId, deletedAt: null } });
    if (!user) throw new NotFoundException({ code: "NOT_FOUND", message: "User not found" });
    return user;
  }

  /** SUPER_ADMIN cannot be deleted or demoted if it's the last one. */
  private async guardLastSuperAdmin(orgId: string, userId: string, action?: "demote") {
    if (!action) return;
    const target = await this.prisma.user.findFirst({ where: { id: userId, orgId }, include: { role: true } });
    if (target?.role.key !== "SUPER_ADMIN") return;

    const activeSuperAdmins = await this.prisma.user.count({
      where: { orgId, status: "ACTIVE", deletedAt: null, role: { key: "SUPER_ADMIN" } },
    });
    if (activeSuperAdmins <= 1) {
      throw new ForbiddenException({ code: "LAST_SUPER_ADMIN", message: "Cannot demote or deactivate the last active Super Admin" });
    }
  }
}
