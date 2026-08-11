import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomBytes, createHash } from "node:crypto";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { MailService } from "../../infra/mail/mail.service";
import { welcomeInvitationMail } from "../../infra/mail/templates";
import { AuditService } from "../audit/audit.service";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
  ) {}

  async create(orgId: string, invitedById: string, input: { email: string; roleId: string; departmentId?: string; projectIds: string[] }) {
    const email = input.email.toLowerCase();

    const existingUser = await this.prisma.user.findUnique({ where: { orgId_email: { orgId, email } } });
    if (existingUser && existingUser.status === "ACTIVE") {
      throw new ConflictException({ code: "CONFLICT", message: "A user with this email already exists" });
    }

    const role = await this.prisma.role.findFirst({ where: { id: input.roleId, OR: [{ orgId }, { orgId: null }] } });
    if (!role) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Unknown role" });

    const raw = randomBytes(32).toString("hex");
    const invitedBy = await this.prisma.user.findUniqueOrThrow({ where: { id: invitedById } });
    const org = await this.prisma.organisation.findUniqueOrThrow({ where: { id: orgId } });

    const invitation = await this.prisma.invitation.create({
      data: {
        orgId,
        email,
        roleId: input.roleId,
        departmentId: input.departmentId,
        projectIds: input.projectIds,
        invitedById,
        tokenHash: hashToken(raw),
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
    });

    const acceptUrl = `${this.config.get<string>("APP_URL")}/accept-invitation?token=${raw}`;
    await this.mail.send(
      email,
      welcomeInvitationMail({ orgName: org.name, inviterName: `${invitedBy.firstName} ${invitedBy.lastName}`, acceptUrl, expiresInDays: 7 }),
    );

    await this.audit.log({ orgId, userId: invitedById, action: "CREATE", entityType: "Invitation", entityId: invitation.id, summary: `Invited ${email}` });
    return invitation;
  }

  async list(orgId: string) {
    return this.prisma.invitation.findMany({
      where: { orgId, acceptedAt: null, revokedAt: null },
      orderBy: { createdAt: "desc" },
    });
  }

  async resend(orgId: string, id: string, actorId: string) {
    const invitation = await this.prisma.invitation.findFirst({ where: { id, orgId } });
    if (!invitation) throw new NotFoundException({ code: "NOT_FOUND", message: "Invitation not found" });
    if (invitation.acceptedAt) throw new BadRequestException({ code: "CONFLICT", message: "Invitation already accepted" });

    const raw = randomBytes(32).toString("hex");
    const invitedBy = await this.prisma.user.findUniqueOrThrow({ where: { id: actorId } });
    const org = await this.prisma.organisation.findUniqueOrThrow({ where: { id: orgId } });

    await this.prisma.invitation.update({
      where: { id },
      data: { tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + INVITE_TTL_MS), revokedAt: null },
    });

    const acceptUrl = `${this.config.get<string>("APP_URL")}/accept-invitation?token=${raw}`;
    await this.mail.send(
      invitation.email,
      welcomeInvitationMail({ orgName: org.name, inviterName: `${invitedBy.firstName} ${invitedBy.lastName}`, acceptUrl, expiresInDays: 7 }),
    );
  }

  async revoke(orgId: string, id: string) {
    const invitation = await this.prisma.invitation.findFirst({ where: { id, orgId } });
    if (!invitation) throw new NotFoundException({ code: "NOT_FOUND", message: "Invitation not found" });
    await this.prisma.invitation.update({ where: { id }, data: { revokedAt: new Date() } });
  }
}
