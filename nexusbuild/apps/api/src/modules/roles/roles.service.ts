import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PERMISSION_CATALOGUE } from "@nexusbuild/permissions";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { RedisService } from "../../infra/redis/redis.service";
import { AuditService } from "../audit/audit.service";
import type { CreateRoleInput } from "@nexusbuild/contracts";

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
  ) {}

  list(orgId: string) {
    return this.prisma.role.findMany({
      where: { OR: [{ orgId }, { orgId: null }] },
      orderBy: { level: "desc" },
      include: { _count: { select: { users: true } } },
    });
  }

  async get(orgId: string, id: string) {
    const role = await this.prisma.role.findFirst({
      where: { id, OR: [{ orgId }, { orgId: null }] },
      include: { permissions: { include: { permission: true } } },
    });
    if (!role) throw new NotFoundException({ code: "NOT_FOUND", message: "Role not found" });
    return role;
  }

  permissionsGrouped() {
    const groups = new Map<string, typeof PERMISSION_CATALOGUE>();
    for (const p of PERMISSION_CATALOGUE) {
      const list = groups.get(p.group) ?? [];
      list.push(p);
      groups.set(p.group, list);
    }
    return Array.from(groups.entries()).map(([group, permissions]) => ({ group, permissions }));
  }

  async create(orgId: string, actorId: string, input: CreateRoleInput) {
    const existing = await this.prisma.role.findFirst({ where: { orgId, key: input.key } });
    if (existing) throw new BadRequestException({ code: "CONFLICT", message: "A role with this key already exists" });

    const role = await this.prisma.role.create({
      data: { orgId, key: input.key, name: input.name, description: input.description, level: input.level, colorHex: input.colorHex, isGlobal: false, isSystem: false },
    });
    await this.audit.log({ orgId, userId: actorId, action: "CREATE", entityType: "Role", entityId: role.id, summary: `Created custom role ${role.name}` });
    return role;
  }

  async updatePermissions(orgId: string, actorId: string, id: string, permissionKeys: string[]) {
    const role = await this.prisma.role.findFirst({ where: { id, OR: [{ orgId }, { orgId: null }] } });
    if (!role) throw new NotFoundException({ code: "NOT_FOUND", message: "Role not found" });
    if (role.key === "SUPER_ADMIN") {
      throw new ForbiddenException({ code: "INSUFFICIENT_PERMISSIONS", message: "SUPER_ADMIN permissions are fixed in code, not editable" });
    }

    const perms = await this.prisma.permission.findMany({ where: { key: { in: permissionKeys } } });

    await this.prisma.$transaction([
      this.prisma.rolePermission.deleteMany({ where: { roleId: id } }),
      this.prisma.rolePermission.createMany({ data: perms.map((p) => ({ roleId: id, permissionId: p.id })), skipDuplicates: true }),
    ]);

    // Bump the cached version so already-issued tokens are forced to refresh.
    await this.redis.set(`role:${id}:v`, Date.now());

    await this.audit.log({ orgId, userId: actorId, action: "PERMISSION_CHANGED", entityType: "Role", entityId: id, summary: `${role.name} permissions updated (${perms.length} granted)` });
    return this.get(orgId, id);
  }
}
