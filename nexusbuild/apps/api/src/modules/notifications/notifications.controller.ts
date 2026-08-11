import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from "@nestjs/common";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { NotificationsService } from "./notifications.service";
import type { NotificationType } from "@prisma/client";

@Controller("notifications")
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthContext, @Query("unread") unread?: string) {
    return this.notifications.list(user.sub, unread === "true");
  }

  @Get("unread-count")
  unreadCount(@CurrentUser() user: AuthContext) {
    return this.notifications.unreadCount(user.sub);
  }

  @Patch(":id/read")
  @HttpCode(204)
  async markRead(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    await this.notifications.markRead(user.sub, id);
  }

  @Post("read-all")
  @HttpCode(204)
  async markAllRead(@CurrentUser() user: AuthContext) {
    await this.notifications.markAllRead(user.sub);
  }

  @Get("preferences")
  getPreferences(@CurrentUser() user: AuthContext) {
    return this.notifications.getPreferences(user.sub);
  }

  @Put("preferences")
  setPreference(@CurrentUser() user: AuthContext, @Body() body: { type: NotificationType; channels: string[]; isEnabled: boolean }) {
    return this.notifications.setPreference(user.sub, body.type, body.channels, body.isEnabled);
  }
}
