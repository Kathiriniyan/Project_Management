import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { RedisService } from "../../infra/redis/redis.service";
import { MailService } from "../../infra/mail/mail.service";
import { suspiciousLoginMail } from "../../infra/mail/templates";

export interface TokenSubject {
  id: string;
  orgId: string;
  roleId: string;
  roleKey: string;
  isGlobalRole: boolean;
  permissions: string[];
  mustChangePassword: boolean;
}

const REUSE_GRACE_MS = 30_000;

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly mail: MailService,
  ) {}

  private get privateKey() {
    return Buffer.from(this.config.get<string>("JWT_PRIVATE_KEY_BASE64")!, "base64").toString("utf8");
  }

  private get publicKey() {
    return Buffer.from(this.config.get<string>("JWT_PUBLIC_KEY_BASE64")!, "base64").toString("utf8");
  }

  async signAccessToken(subject: TokenSubject, sessionId: string) {
    const ttl = this.config.get<number>("JWT_ACCESS_TTL")!;
    const rv = (await this.redis.get<number>(`role:${subject.roleId}:v`)) ?? 0;
    const jti = randomUUID();

    const token = await this.jwt.signAsync(
      {
        sub: subject.id,
        orgId: subject.orgId,
        roleId: subject.roleId,
        roleKey: subject.roleKey,
        isGlobalRole: subject.isGlobalRole,
        perms: subject.permissions,
        sid: sessionId,
        jti,
        rv,
        mustChangePassword: subject.mustChangePassword,
      },
      {
        privateKey: this.privateKey,
        algorithm: "RS256",
        expiresIn: ttl,
        issuer: this.config.get<string>("JWT_ISSUER"),
        audience: this.config.get<string>("JWT_AUDIENCE"),
      },
    );

    return { accessToken: token, expiresIn: ttl };
  }

  /** Short-lived, narrow-purpose token used between "password verified" and "MFA code verified". */
  async signMfaChallengeToken(userId: string) {
    return this.jwt.signAsync(
      { sub: userId, purpose: "mfa-challenge" },
      { privateKey: this.privateKey, algorithm: "RS256", expiresIn: 300, issuer: this.config.get<string>("JWT_ISSUER"), audience: this.config.get<string>("JWT_AUDIENCE") },
    );
  }

  async verifyMfaChallengeToken(token: string): Promise<string> {
    try {
      const claims = await this.jwt.verifyAsync<{ sub: string; purpose: string }>(token, {
        publicKey: this.publicKey,
        algorithms: ["RS256"],
        issuer: this.config.get<string>("JWT_ISSUER"),
        audience: this.config.get<string>("JWT_AUDIENCE"),
      });
      if (claims.purpose !== "mfa-challenge") throw new Error("wrong purpose");
      return claims.sub;
    } catch {
      throw new UnauthorizedException({ code: "MFA_INVALID_CODE", message: "MFA challenge expired or invalid, please log in again" });
    }
  }

  hashToken(raw: string): string {
    return createHash("sha256").update(raw).digest("hex");
  }

  async createSession(userId: string, ipAddress?: string, userAgent?: string) {
    const refreshTtlSec = this.config.get<number>("JWT_REFRESH_TTL")!;
    return this.prisma.session.create({
      data: {
        userId,
        ipAddress,
        userAgent,
        deviceLabel: this.labelFromUserAgent(userAgent),
        expiresAt: new Date(Date.now() + refreshTtlSec * 1000),
      },
    });
  }

  async issueRefreshToken(userId: string, sessionId: string, family: string = randomUUID()) {
    const raw = randomBytes(32).toString("hex");
    const refreshTtlSec = this.config.get<number>("JWT_REFRESH_TTL")!;
    const created = await this.prisma.refreshToken.create({
      data: {
        sessionId,
        userId,
        tokenHash: this.hashToken(raw),
        family,
        expiresAt: new Date(Date.now() + refreshTtlSec * 1000),
      },
    });
    return { raw, id: created.id };
  }

  /**
   * Refresh rotation with reuse detection (see 03-BACKEND-NESTJS.md §2.2).
   * A 30s grace window on `usedAt` prevents false positives from two tabs
   * refreshing near-simultaneously.
   */
  async rotateRefreshToken(rawToken: string, ipAddress?: string, userAgent?: string) {
    const tokenHash = this.hashToken(rawToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { session: true, user: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    });

    if (!existing) {
      throw new UnauthorizedException({ code: "TOKEN_INVALID", message: "Invalid refresh token" });
    }

    const now = Date.now();
    const alreadyUsed = existing.usedAt && now - existing.usedAt.getTime() > REUSE_GRACE_MS;
    if (existing.revokedAt || alreadyUsed) {
      await this.revokeFamily(existing.family, existing.userId);
      await this.mail.send(existing.user.email, suspiciousLoginMail({ ipAddress, userAgent }));
      throw new UnauthorizedException({ code: "TOKEN_REUSE_DETECTED", message: "Refresh token reuse detected — all sessions revoked" });
    }

    if (existing.expiresAt.getTime() < now) {
      throw new UnauthorizedException({ code: "TOKEN_EXPIRED", message: "Refresh token expired" });
    }

    if (!existing.usedAt) {
      await this.prisma.refreshToken.update({ where: { id: existing.id }, data: { usedAt: new Date() } });
    }

    const { raw: newRaw, id: newTokenId } = await this.issueRefreshToken(existing.userId, existing.sessionId, existing.family);
    await this.prisma.refreshToken.update({ where: { id: existing.id }, data: { replacedById: newTokenId } });

    await this.prisma.session.update({ where: { id: existing.sessionId }, data: { lastSeenAt: new Date(), ipAddress, userAgent } });

    const user = existing.user;
    const permissions = user.role.permissions.map((rp) => rp.permission.key);
    const { accessToken, expiresIn } = await this.signAccessToken(
      {
        id: user.id,
        orgId: user.orgId,
        roleId: user.roleId,
        roleKey: user.role.key,
        isGlobalRole: user.role.isGlobal,
        permissions,
        mustChangePassword: user.mustChangePassword,
      },
      existing.sessionId,
    );

    return { accessToken, expiresIn, refreshToken: newRaw, sessionId: existing.sessionId };
  }

  async revokeFamily(family: string, userId: string) {
    await this.prisma.$transaction([
      this.prisma.refreshToken.updateMany({ where: { family }, data: { revokedAt: new Date() } }),
      this.prisma.session.updateMany({ where: { userId, refreshTokens: { some: { family } } }, data: { revokedAt: new Date() } }),
    ]);
  }

  async revokeSession(sessionId: string) {
    await this.prisma.$transaction([
      this.prisma.session.update({ where: { id: sessionId }, data: { revokedAt: new Date() } }),
      this.prisma.refreshToken.updateMany({ where: { sessionId }, data: { revokedAt: new Date() } }),
    ]);
  }

  async revokeAllSessionsForUser(userId: string, exceptSessionId?: string) {
    await this.prisma.$transaction([
      this.prisma.session.updateMany({ where: { userId, id: { not: exceptSessionId }, revokedAt: null }, data: { revokedAt: new Date() } }),
      this.prisma.refreshToken.updateMany({ where: { userId, sessionId: { not: exceptSessionId }, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
  }

  private labelFromUserAgent(ua?: string): string {
    if (!ua) return "Unknown device";
    if (/chrome/i.test(ua) && /mac/i.test(ua)) return "Chrome on macOS";
    if (/chrome/i.test(ua)) return "Chrome";
    if (/safari/i.test(ua)) return "Safari";
    if (/firefox/i.test(ua)) return "Firefox";
    return "Browser";
  }
}
