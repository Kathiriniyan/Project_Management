import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Prisma, PrismaClient } from "@prisma/client";

/**
 * Models that carry a `deletedAt` column — soft delete applies to these
 * only. Keep this list in sync with schema.prisma; a mismatch here just
 * means that model's deletes are hard instead of soft, not a crash.
 */
const SOFT_DELETE_MODELS = new Set([
  "Comment",
  "Department",
  "Document",
  "FileObject",
  "Material",
  "MaterialRequest",
  "Organisation",
  "Phase",
  "Project",
  "Quotation",
  "Role",
  "SpecialItem",
  "Task",
  "User",
  "Vendor",
]);

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log: [
        { emit: "event", level: "warn" },
        { emit: "event", level: "error" },
      ],
    });

    this.$use(async (params, next) => {
      if (!params.model || !SOFT_DELETE_MODELS.has(params.model)) {
        return next(params);
      }

      if (params.action === "delete") {
        params.action = "update";
        params.args.data = { deletedAt: new Date() };
      }
      if (params.action === "deleteMany") {
        params.action = "updateMany";
        params.args.data = { ...(params.args.data ?? {}), deletedAt: new Date() };
      }
      return next(params);
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (this as any).$on("warn", (e: Prisma.LogEvent) => this.logger.warn(e.message));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (this as any).$on("error", (e: Prisma.LogEvent) => this.logger.error(e.message));
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
