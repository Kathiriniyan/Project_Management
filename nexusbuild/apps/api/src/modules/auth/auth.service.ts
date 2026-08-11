import { BadRequestException, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcryptjs";
import { randomBytes, createHash } from "node:crypto";
import type { AuthUserDto, LoginResponseDto } from "@nexusbuild/contracts";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { MailService } from "../../infra/mail/mail.service";
import { accountLockedMail, emailVerificationMail, passwordChangedMail, passwordResetMail } from "../../infra/mail/templates";
import { AuditService } from "../audit/audit.service";
import { MembershipService } from "../../common/services/membership.service";
import { permissionsOf, toAuthUserDto, userWithRole, type UserWithRole } from "./auth.mapper";
import { MfaService } from "./mfa.service";
import { TokenService } from "./token.service";

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

/** Internal shape between service and controller — refreshToken is set as an httpOnly cookie, never returned in the JSON body. */
export type LoginResult = LoginResponseDto & { refreshToken?: string };

// A precomputed hash so a login with a non-existent email takes the same
// time as one with a real email + wrong password — no user enumeration
// via response timing.
const DUMMY_HASH = bcrypt.hashSync("nexusbuild-dummy-password-for-timing-safety", 10);

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly tokens: TokenService,
    private readonly mfa: MfaService,
    private readonly audit: AuditService,
    private readonly membership: MembershipService,
    private readonly mail: MailService,
  ) {}

  async login(email: string, password: string, meta: RequestMeta): Promise<LoginResult> {
    const normalizedEmail = email.toLowerCase();
    const user = await this.prisma.user.findFirst({ where: { email: normalizedEmail }, ...userWithRole });

    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH);
      throw new UnauthorizedException({ code: "INVALID_CREDENTIALS", message: "Invalid email or password" });
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      throw new ForbiddenException({ code: "ACCOUNT_LOCKED", message: "Account is temporarily locked. Try again later." });
    }

    if (user.status !== "ACTIVE" || !user.passwordHash) {
      await bcrypt.compare(password, DUMMY_HASH);
      throw new UnauthorizedException({ code: "INVALID_CREDENTIALS", message: "Invalid email or password" });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      await this.registerFailedLogin(user.id, user.failedLoginCount, meta);
      throw new UnauthorizedException({ code: "INVALID_CREDENTIALS", message: "Invalid email or password" });
    }

    if (user.failedLoginCount > 0 || user.lockedUntil) {
      await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
    }

    if (user.mfaEnabled) {
      const mfaToken = await this.tokens.signMfaChallengeToken(user.id);
      return {
        user: toAuthUserDto(user),
        accessToken: "",
        expiresIn: 0,
        requiresMfa: true,
        mfaToken,
      };
    }

    return this.completeLogin(user, meta);
  }

  async verifyMfaAndLogin(mfaToken: string, code: string, meta: RequestMeta): Promise<LoginResult> {
    const userId = await this.tokens.verifyMfaChallengeToken(mfaToken);
    const ok = await this.mfa.verify(userId, code);
    if (!ok) {
      throw new UnauthorizedException({ code: "MFA_INVALID_CODE", message: "Invalid authentication code" });
    }
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, ...userWithRole });
    return this.completeLogin(user, meta);
  }

  private async completeLogin(user: UserWithRole, meta: RequestMeta): Promise<LoginResult> {
    const session = await this.tokens.createSession(user.id, meta.ipAddress, meta.userAgent);
    const { raw: refreshToken } = await this.tokens.issueRefreshToken(user.id, session.id);
    const { accessToken, expiresIn } = await this.tokens.signAccessToken(
      { id: user.id, orgId: user.orgId, roleId: user.roleId, roleKey: user.role.key, isGlobalRole: user.role.isGlobal, permissions: permissionsOf(user), mustChangePassword: user.mustChangePassword },
      session.id,
    );

    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), lastLoginIp: meta.ipAddress } });
    await this.audit.log({ orgId: user.orgId, userId: user.id, action: "LOGIN", entityType: "User", entityId: user.id, summary: `${user.email} logged in`, ipAddress: meta.ipAddress, userAgent: meta.userAgent });

    return {
      user: toAuthUserDto(user),
      accessToken,
      expiresIn,
      requiresPasswordChange: user.mustChangePassword || undefined,
      refreshToken,
    };
  }

  private async registerFailedLogin(userId: string, currentCount: number, meta: RequestMeta) {
    const maxAttempts = this.config.get<number>("LOGIN_MAX_ATTEMPTS")!;
    const lockoutMinutes = this.config.get<number>("LOGIN_LOCKOUT_MINUTES")!;
    const newCount = currentCount + 1;
    const data: { failedLoginCount: number; lockedUntil?: Date } = { failedLoginCount: newCount };
    if (newCount >= maxAttempts) {
      data.lockedUntil = new Date(Date.now() + lockoutMinutes * 60_000);
    }
    const user = await this.prisma.user.update({ where: { id: userId }, data });
    await this.audit.log({ orgId: user.orgId, userId: user.id, action: "LOGIN_FAILED", entityType: "User", entityId: user.id, summary: `Failed login attempt (${newCount}/${maxAttempts})`, ipAddress: meta.ipAddress, userAgent: meta.userAgent });
    if (data.lockedUntil) {
      await this.mail.send(user.email, accountLockedMail({ unlockMinutes: lockoutMinutes }));
    }
  }

  async refresh(rawRefreshToken: string, meta: RequestMeta) {
    return this.tokens.rotateRefreshToken(rawRefreshToken, meta.ipAddress, meta.userAgent);
  }

  async logout(sessionId: string) {
    await this.tokens.revokeSession(sessionId);
  }

  async logoutAll(userId: string) {
    await this.tokens.revokeAllSessionsForUser(userId);
  }

  async me(userId: string): Promise<AuthUserDto> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, ...userWithRole });
    return toAuthUserDto(user);
  }

  async updateProfile(userId: string, data: { firstName?: string; lastName?: string; phone?: string; locale?: string; timezone?: string }) {
    const user = await this.prisma.user.update({ where: { id: userId }, data, ...userWithRole });
    return toAuthUserDto(user);
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string, sessionId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.passwordHash || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new UnauthorizedException({ code: "INVALID_CREDENTIALS", message: "Current password is incorrect" });
    }
    const rounds = this.config.get<number>("BCRYPT_ROUNDS")!;
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await bcrypt.hash(newPassword, rounds), mustChangePassword: false },
    });
    await this.tokens.revokeAllSessionsForUser(userId, sessionId);
    await this.audit.log({ orgId: user.orgId, userId: user.id, action: "PASSWORD_CHANGED", entityType: "User", entityId: user.id, summary: `${user.email} changed their password` });
    await this.mail.send(user.email, passwordChangedMail());
  }

  async listSessions(userId: string) {
    return this.prisma.session.findMany({
      where: { userId, revokedAt: null },
      orderBy: { lastSeenAt: "desc" },
      select: { id: true, deviceLabel: true, userAgent: true, ipAddress: true, lastSeenAt: true, createdAt: true, expiresAt: true },
    });
  }

  async revokeSession(userId: string, sessionId: string) {
    const session = await this.prisma.session.findFirst({ where: { id: sessionId, userId } });
    if (!session) throw new UnauthorizedException({ code: "NOT_FOUND", message: "Session not found" });
    await this.tokens.revokeSession(sessionId);
  }

  async setupMfa(userId: string, email: string) {
    return this.mfa.setup(userId, email);
  }

  async enableMfa(userId: string, code: string) {
    return this.mfa.enable(userId, code);
  }

  async disableMfa(userId: string, password: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException({ code: "INVALID_CREDENTIALS", message: "Password is incorrect" });
    }
    await this.mfa.disable(userId);
  }

  /** Used by ProjectScopeGuard indirectly via MembershipService — exposed for the /auth/me "projects" field. */
  async myProjectMemberships(userId: string) {
    return this.membership.getForUser(userId);
  }

  /** Always resolves — never reveals whether the email exists (no user enumeration). */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findFirst({ where: { email: email.toLowerCase(), status: "ACTIVE" } });
    if (!user) return;

    const raw = randomBytes(32).toString("hex");
    await this.prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) },
    });

    const resetUrl = `${this.config.get<string>("APP_URL")}/reset-password?token=${raw}`;
    await this.mail.send(user.email, passwordResetMail({ resetUrl }));
  }

  async resetPassword(rawToken: string, newPassword: string): Promise<void> {
    const record = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(rawToken) } });
    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException({ code: "RESET_TOKEN_INVALID_OR_EXPIRED", message: "This reset link is invalid or has expired" });
    }

    const rounds = this.config.get<number>("BCRYPT_ROUNDS")!;
    const user = await this.prisma.user.update({
      where: { id: record.userId },
      data: { passwordHash: await bcrypt.hash(newPassword, rounds), mustChangePassword: false, failedLoginCount: 0, lockedUntil: null },
    });
    await this.prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } });
    await this.tokens.revokeAllSessionsForUser(user.id);
    await this.audit.log({ orgId: user.orgId, userId: user.id, action: "PASSWORD_CHANGED", entityType: "User", entityId: user.id, summary: `${user.email} reset their password via email link` });
    await this.mail.send(user.email, passwordChangedMail());
  }

  async sendVerificationEmail(userId: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const raw = randomBytes(32).toString("hex");
    await this.prisma.emailVerificationToken.create({
      data: { userId: user.id, email: user.email, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + VERIFY_TOKEN_TTL_MS) },
    });
    const verifyUrl = `${this.config.get<string>("APP_URL")}/verify-email?token=${raw}`;
    await this.mail.send(user.email, emailVerificationMail({ verifyUrl }));
  }

  async verifyEmail(rawToken: string): Promise<void> {
    const record = await this.prisma.emailVerificationToken.findUnique({ where: { tokenHash: hashToken(rawToken) } });
    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException({ code: "VERIFICATION_TOKEN_INVALID_OR_EXPIRED", message: "This verification link is invalid or has expired" });
    }
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } }),
      this.prisma.emailVerificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    ]);
  }

  async acceptInvitation(rawToken: string, firstName: string, lastName: string, password: string, meta: RequestMeta): Promise<LoginResult> {
    const invitation = await this.prisma.invitation.findUnique({ where: { tokenHash: hashToken(rawToken) } });
    if (!invitation || invitation.revokedAt || invitation.acceptedAt || invitation.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException({ code: "INVITATION_INVALID_OR_EXPIRED", message: "This invitation is invalid or has expired" });
    }

    const rounds = this.config.get<number>("BCRYPT_ROUNDS")!;
    const passwordHash = await bcrypt.hash(password, rounds);

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.upsert({
        where: { orgId_email: { orgId: invitation.orgId, email: invitation.email } },
        create: {
          orgId: invitation.orgId,
          email: invitation.email,
          firstName,
          lastName,
          roleId: invitation.roleId,
          departmentId: invitation.departmentId,
          passwordHash,
          status: "ACTIVE",
          emailVerifiedAt: new Date(),
        },
        update: { firstName, lastName, passwordHash, status: "ACTIVE", emailVerifiedAt: new Date() },
        ...userWithRole,
      });
      await tx.invitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } });
      if (invitation.projectIds.length > 0) {
        await tx.projectMember.createMany({
          data: invitation.projectIds.map((projectId) => ({ projectId, userId: created.id })),
          skipDuplicates: true,
        });
      }
      return created;
    });

    await this.audit.log({ orgId: user.orgId, userId: user.id, action: "CREATE", entityType: "User", entityId: user.id, summary: `${user.email} accepted their invitation` });
    return this.completeLogin(user, meta);
  }
}
