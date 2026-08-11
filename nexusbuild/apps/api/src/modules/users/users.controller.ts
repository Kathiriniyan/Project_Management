import { Body, Controller, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { createUserSchema, updateUserRoleSchema, updateUserSchema, updateUserStatusSchema, type CreateUserInput, type UpdateUserInput, type UpdateUserRoleInput, type UpdateUserStatusInput } from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { UsersService } from "./users.service";

@Controller("users")
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Permissions("user:read")
  list(@CurrentUser() user: AuthContext, @Query("page") page = "1", @Query("limit") limit = "20", @Query("q") q?: string, @Query("status") status?: string, @Query("roleId") roleId?: string) {
    return this.users.list(user.orgId, { page: Number(page), limit: Number(limit), q, status, roleId });
  }

  @Get(":id")
  @Permissions("user:read")
  get(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.users.get(user.orgId, id);
  }

  @Post()
  @Permissions("user:create")
  create(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(createUserSchema)) body: CreateUserInput) {
    return this.users.create(user.orgId, user.sub, body);
  }

  @Patch(":id")
  @Permissions("user:update")
  update(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateUserSchema)) body: UpdateUserInput) {
    return this.users.update(user.orgId, user.sub, id, body);
  }

  @Patch(":id/status")
  @Permissions("user:deactivate")
  updateStatus(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateUserStatusSchema)) body: UpdateUserStatusInput) {
    return this.users.updateStatus(user.orgId, user.sub, id, body.status);
  }

  @Patch(":id/role")
  @Permissions("user:update")
  updateRole(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateUserRoleSchema)) body: UpdateUserRoleInput) {
    return this.users.updateRole(user.orgId, user.sub, id, body.roleId);
  }
}
