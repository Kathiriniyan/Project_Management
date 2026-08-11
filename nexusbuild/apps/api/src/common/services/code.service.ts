import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma/prisma.service";

/**
 * Atomic per-org document numbering.
 *
 * Counting existing rows (`count() + 1`) is not safe here: two concurrent
 * requests read the same count and mint the same code, and soft-deleted rows
 * make the count shrink so a later row reuses a number that already exists in
 * the audit trail. Procurement codes (PO, GRN, invoice) end up on paper sent
 * to vendors, so they have to be unique and monotonic.
 *
 * This uses a single upsert-and-increment statement against SystemSetting, so
 * the increment happens inside Postgres under a row lock.
 */
@Injectable()
export class CodeService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * @param scopeKey Counter identity, e.g. `counter.po.2026` or
   *                 `counter.snag.<projectId>` for project-scoped sequences.
   * @param format   Renders the allocated number into the final code.
   */
  async next(orgId: string, scopeKey: string, format: (n: number) => string): Promise<string> {
    const rows = await this.prisma.$queryRaw<Array<{ value: number }>>`
      INSERT INTO "SystemSetting" ("id", "orgId", "key", "value", "updatedAt")
      VALUES (gen_random_uuid(), ${orgId}::uuid, ${scopeKey}, to_jsonb(1), now())
      ON CONFLICT ("orgId", "key")
      DO UPDATE SET "value" = to_jsonb(("SystemSetting"."value"::text)::int + 1), "updatedAt" = now()
      RETURNING ("value"::text)::int AS value
    `;
    return format(rows[0]?.value ?? 1);
  }

  /** `PREFIX-2026-0001` — the year-partitioned form used by most documents. */
  async nextYearly(orgId: string, prefix: string, pad = 4): Promise<string> {
    const year = new Date().getFullYear();
    return this.next(orgId, `counter.${prefix.toLowerCase()}.${year}`, (n) => `${prefix}-${year}-${String(n).padStart(pad, "0")}`);
  }

  /** `PREFIX-0001` scoped to one project, for codes that restart per project. */
  async nextForProject(orgId: string, projectId: string, prefix: string, pad = 4): Promise<string> {
    return this.next(orgId, `counter.${prefix.toLowerCase()}.${projectId}`, (n) => `${prefix}-${String(n).padStart(pad, "0")}`);
  }

  /** `PREFIX-0001` scoped to the organisation. */
  async nextForOrg(orgId: string, prefix: string, pad = 4): Promise<string> {
    return this.next(orgId, `counter.${prefix.toLowerCase()}`, (n) => `${prefix}-${String(n).padStart(pad, "0")}`);
  }
}
