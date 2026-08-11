import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis";
import { randomUUID } from "node:crypto";

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  readonly client: Redis;
  private readonly prefix: string;
  private readonly lockTokens = new Map<string, string>();

  constructor(private readonly config: ConfigService) {
    this.client = new Redis(this.config.get<string>("REDIS_URL")!, { lazyConnect: true });
    this.prefix = this.config.get<string>("REDIS_PREFIX") ?? "nb:v1";
  }

  async onModuleInit() {
    await this.client.connect();
  }

  async onModuleDestroy() {
    this.client.disconnect();
  }

  key(...parts: string[]): string {
    return [this.prefix, ...parts].join(":");
  }

  async get<T = string>(key: string): Promise<T | null> {
    const raw = await this.client.get(this.key(key));
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return raw as unknown as T;
    }
  }

  async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    const payload = typeof value === "string" ? value : JSON.stringify(value);
    if (ttlSeconds) {
      await this.client.set(this.key(key), payload, "EX", ttlSeconds);
    } else {
      await this.client.set(this.key(key), payload);
    }
  }

  async del(key: string): Promise<void> {
    await this.client.del(this.key(key));
  }

  /**
   * Distributed lock so only one API replica runs a given critical section
   * (e.g. the boot-time bootstrap seed). Returns false if another replica
   * already holds it.
   */
  async acquireLock(name: string, ttlMs: number): Promise<boolean> {
    const token = randomUUID();
    const key = this.key("lock", name);
    const result = await this.client.set(key, token, "PX", ttlMs, "NX");
    if (result === "OK") {
      this.lockTokens.set(name, token);
      return true;
    }
    return false;
  }

  async releaseLock(name: string): Promise<void> {
    const token = this.lockTokens.get(name);
    if (!token) return;
    const key = this.key("lock", name);
    const script = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end
    `;
    await this.client.eval(script, 1, key, token);
    this.lockTokens.delete(name);
  }
}
