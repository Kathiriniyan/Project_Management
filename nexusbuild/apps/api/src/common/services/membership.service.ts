import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { RedisService } from "../../infra/redis/redis.service";

export interface MembershipEntry {
  projectId: string;
  projectRole: string;
}

const TTL_SECONDS = 15 * 60;

@Injectable()
export class MembershipService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async getForUser(userId: string): Promise<MembershipEntry[]> {
    const cacheKey = `user:${userId}:projects`;
    const cached = await this.redis.get<MembershipEntry[]>(cacheKey);
    if (cached) return cached;

    const rows = await this.prisma.projectMember.findMany({
      where: { userId, leftAt: null },
      select: { projectId: true, projectRole: true },
    });
    const memberships = rows.map((r) => ({ projectId: r.projectId, projectRole: r.projectRole as string }));
    await this.redis.set(cacheKey, memberships, TTL_SECONDS);
    return memberships;
  }

  async invalidate(userId: string): Promise<void> {
    await this.redis.del(`user:${userId}:projects`);
  }
}
