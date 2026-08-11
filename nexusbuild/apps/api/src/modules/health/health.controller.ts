import { Controller, Get } from "@nestjs/common";
import { Public } from "../../common/decorators/public.decorator";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { RedisService } from "../../infra/redis/redis.service";

@Controller("health")
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  @Public()
  liveness() {
    return { status: "ok" };
  }

  @Get("ready")
  @Public()
  async readiness() {
    const checks = { postgres: false, redis: false };
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      checks.postgres = true;
    } catch {
      // leave false
    }
    try {
      const pong = await this.redis.client.ping();
      checks.redis = pong === "PONG";
    } catch {
      // leave false
    }
    const ready = Object.values(checks).every(Boolean);
    return { status: ready ? "ok" : "degraded", checks };
  }
}
