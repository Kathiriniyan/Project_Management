import { Injectable, Optional } from "@nestjs/common";
import { NotificationType, TaskPriority } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { MailService } from "../../infra/mail/mail.service";
import { NotificationsGateway } from "./notifications.gateway";

export interface DispatchInput {
  orgId: string;
  type: NotificationType;
  recipients: string[];
  title: string;
  body: string;
  entityType?: string;
  entityId?: string;
  actionUrl?: string;
  priority?: TaskPriority;
}

const DEDUPE_WINDOW_MS = 5 * 60 * 1000;

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    /** Absent in the worker process (no HTTP server to bind Socket.IO to there) — dispatch() degrades to DB + mail only. */
    @Optional() private readonly gateway?: NotificationsGateway,
  ) {}

  /** Fans out: DB row → live socket push → queued email if the recipient's preferences allow it. Deduped per (user, type, entity) within a 5-minute window. */
  async dispatch(input: DispatchInput): Promise<void> {
    const uniqueRecipients = Array.from(new Set(input.recipients));
    if (uniqueRecipients.length === 0) return;

    for (const userId of uniqueRecipients) {
      if (input.entityId && (await this.isDuplicate(userId, input.type, input.entityId))) continue;

      const notification = await this.prisma.notification.create({
        data: {
          orgId: input.orgId,
          userId,
          type: input.type,
          title: input.title,
          body: input.body,
          entityType: input.entityType,
          entityId: input.entityId,
          actionUrl: input.actionUrl,
          priority: input.priority ?? "MEDIUM",
          channelsSent: ["IN_APP"],
        },
      });

      this.gateway?.emitToUser(userId, "notification.new", notification);

      const prefs = await this.prisma.notificationPreference.findUnique({ where: { userId_type: { userId, type: input.type } } });
      const emailEnabled = prefs ? prefs.isEnabled && prefs.channels.includes("EMAIL") : true;
      if (emailEnabled) {
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (user) {
          await this.mail.send(user.email, {
            subject: input.title,
            html: `<p>${input.body}</p>`,
            text: input.body,
          });
        }
      }
    }
  }

  private async isDuplicate(userId: string, type: NotificationType, entityId: string): Promise<boolean> {
    const recent = await this.prisma.notification.findFirst({
      where: { userId, type, entityId, readAt: null, createdAt: { gte: new Date(Date.now() - DEDUPE_WINDOW_MS) } },
    });
    return !!recent;
  }

  async list(userId: string, unreadOnly: boolean) {
    return this.prisma.notification.findMany({
      where: { userId, archivedAt: null, ...(unreadOnly ? { readAt: null } : {}) },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
  }

  async unreadCount(userId: string) {
    return this.prisma.notification.count({ where: { userId, readAt: null, archivedAt: null } });
  }

  async markRead(userId: string, id: string) {
    await this.prisma.notification.updateMany({ where: { id, userId }, data: { readAt: new Date() } });
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  }

  async getPreferences(userId: string) {
    return this.prisma.notificationPreference.findMany({ where: { userId } });
  }

  async setPreference(userId: string, type: NotificationType, channels: string[], isEnabled: boolean) {
    return this.prisma.notificationPreference.upsert({
      where: { userId_type: { userId, type } },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      update: { channels: channels as any, isEnabled },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      create: { userId, type, channels: channels as any, isEnabled },
    });
  }
}
