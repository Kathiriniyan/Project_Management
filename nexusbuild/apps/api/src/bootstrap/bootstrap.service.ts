import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { PERMISSION_CATALOGUE, PERMISSION_KEYS, SYSTEM_ROLES, resolveRolePermissions } from "@nexusbuild/permissions";
import { PrismaService } from "../infra/prisma/prisma.service";
import { RedisService } from "../infra/redis/redis.service";

const LOCK_NAME = "bootstrap";
const LOCK_TTL_MS = 30_000;

/**
 * Runs on every application boot, before the HTTP server starts
 * listening. Idempotent — safe to run a hundred times, safe to run
 * concurrently on N replicas (guarded by a Redis lock).
 *
 * The bootstrapped super-admin never exists in a migration or SQL dump:
 * start the app against an empty database and it appears; start it
 * again and nothing duplicates.
 */
@Injectable()
export class BootstrapService implements OnApplicationBootstrap {
  private readonly logger = new Logger(BootstrapService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {}

  async onApplicationBootstrap() {
    const acquired = await this.redis.acquireLock(LOCK_NAME, LOCK_TTL_MS);
    if (!acquired) {
      this.logger.log("Bootstrap held by another replica, skipping");
      return;
    }

    try {
      await this.prisma.$transaction(
        async (tx) => {
          await this.syncPermissions(tx);
          await this.syncSystemRoles(tx);
          const org = await this.ensureOrganisation(tx);
          await this.ensureSuperAdmin(tx, org.id);
          await this.ensureDefaultSettings(tx, org.id);
        },
        { timeout: 20_000 },
      );
      this.logger.log("Bootstrap complete");
    } finally {
      await this.redis.releaseLock(LOCK_NAME);
    }
  }

  /** Permission catalogue is code-owned; the DB mirrors it. */
  private async syncPermissions(tx: Prisma.TransactionClient) {
    for (const p of PERMISSION_CATALOGUE) {
      await tx.permission.upsert({
        where: { key: p.key },
        update: { description: p.description, group: p.group, resource: p.resource, action: p.action },
        create: p,
      });
    }
    await tx.permission.deleteMany({ where: { key: { notIn: PERMISSION_KEYS } } });
  }

  private async syncSystemRoles(tx: Prisma.TransactionClient) {
    for (const def of SYSTEM_ROLES) {
      let role = await tx.role.findFirst({ where: { orgId: null, key: def.key, isSystem: true } });
      if (role) {
        role = await tx.role.update({
          where: { id: role.id },
          data: { name: def.name, description: def.description, isGlobal: def.isGlobal, level: def.level, colorHex: def.colorHex },
        });
      } else {
        role = await tx.role.create({
          data: {
            orgId: null,
            key: def.key,
            name: def.name,
            description: def.description,
            isGlobal: def.isGlobal,
            level: def.level,
            colorHex: def.colorHex,
            isSystem: true,
          },
        });
      }

      const grantedKeys = resolveRolePermissions(def);
      const perms = await tx.permission.findMany({ where: { key: { in: grantedKeys } } });

      // Replace the mapping wholesale so code stays the source of truth.
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
      if (perms.length > 0) {
        await tx.rolePermission.createMany({
          data: perms.map((p) => ({ roleId: role!.id, permissionId: p.id })),
          skipDuplicates: true,
        });
      }

      // Bump the cached permission version so any already-issued access
      // tokens for this role are forced to refresh (JwtAuthGuard checks this).
      await this.redis.set(`role:${role.id}:v`, Date.now());
    }
  }

  private async ensureOrganisation(tx: Prisma.TransactionClient) {
    const name = this.config.get<string>("BOOTSTRAP_ORG_NAME")!;
    const existing = await tx.organisation.findFirst({ where: { name } });
    if (existing) return existing;

    return tx.organisation.create({
      data: {
        name,
        timezone: this.config.get<string>("BOOTSTRAP_ORG_TIMEZONE")!,
        currency: this.config.get<string>("BOOTSTRAP_ORG_CURRENCY")!,
      },
    });
  }

  private async ensureSuperAdmin(tx: Prisma.TransactionClient, orgId: string) {
    const email = this.config.get<string>("BOOTSTRAP_ADMIN_EMAIL")!.toLowerCase();
    const existing = await tx.user.findUnique({ where: { orgId_email: { orgId, email } } });
    if (existing) {
      this.logger.log(`Bootstrap admin already present (${email}) — no action`);
      return existing;
    }

    const rawPassword = this.config.get<string>("BOOTSTRAP_ADMIN_PASSWORD")!;
    if (!rawPassword || rawPassword.length < 12) {
      throw new Error("BOOTSTRAP_ADMIN_PASSWORD must be set and at least 12 characters");
    }

    const role = await tx.role.findFirstOrThrow({ where: { key: "SUPER_ADMIN", isSystem: true } });
    const bcryptRounds = this.config.get<number>("BCRYPT_ROUNDS")!;
    const fullName = this.config.get<string>("BOOTSTRAP_ADMIN_NAME") ?? "System Administrator";
    const [firstName, ...rest] = fullName.split(" ");

    const user = await tx.user.create({
      data: {
        orgId,
        email,
        roleId: role.id,
        firstName: firstName || "System",
        lastName: rest.join(" ") || "Administrator",
        passwordHash: await bcrypt.hash(rawPassword, bcryptRounds),
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        mustChangePassword: this.config.get<boolean>("BOOTSTRAP_FORCE_PASSWORD_CHANGE") ?? true,
        employeeCode: "BC-0001",
        designation: "System Administrator",
      },
    });

    await tx.auditLog.create({
      data: {
        orgId,
        action: "CREATE",
        entityType: "User",
        entityId: user.id,
        summary: `Bootstrap super admin ${email} created on first boot`,
      },
    });
    this.logger.warn(`★ Bootstrap super admin created: ${email} — change this password immediately`);
    return user;
  }

  private async ensureDefaultSettings(tx: Prisma.TransactionClient, orgId: string) {
    await tx.systemSetting.upsert({
      where: { orgId_key: { orgId, key: "approval.material_request" } },
      update: {},
      create: {
        orgId,
        key: "approval.material_request",
        value: [
          { step: 1, roleKey: "PROJECT_MANAGER", scope: "project", thresholdAmount: 0 },
          { step: 2, roleKey: "ADMIN", scope: "global", thresholdAmount: 500000 },
          { step: 3, roleKey: "SUPER_ADMIN", scope: "global", thresholdAmount: 5000000 },
        ] as Prisma.InputJsonValue,
      },
    });
  }
}
