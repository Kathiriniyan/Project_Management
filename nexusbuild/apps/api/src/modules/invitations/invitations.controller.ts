import { Body, Controller, Delete, Get, HttpCode, Param, Post } from "@nestjs/common";
import { inviteUserSchema, type InviteUserInput } from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { InvitationsService } from "./invitations.service";

@Controller("invitations")
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Post()
  @Permissions("user:invite")
  async create(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(inviteUserSchema)) body: InviteUserInput) {
    return this.invitations.create(user.orgId, user.sub, body);
  }

  @Get()
  @Permissions("user:invite")
  async list(@CurrentUser() user: AuthContext) {
    return this.invitations.list(user.orgId);
  }

  @Post(":id/resend")
  @Permissions("user:invite")
  @HttpCode(204)
  async resend(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    await this.invitations.resend(user.orgId, id, user.sub);
  }

  @Delete(":id")
  @Permissions("user:invite")
  @HttpCode(204)
  async revoke(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    await this.invitations.revoke(user.orgId, id);
  }
}
