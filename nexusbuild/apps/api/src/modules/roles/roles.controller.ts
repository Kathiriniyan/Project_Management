import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { createRoleSchema, updateRolePermissionsSchema, type CreateRoleInput, type UpdateRolePermissionsInput } from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { RolesService } from "./roles.service";

@Controller()
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get("roles")
  @Permissions("role:read")
  list(@CurrentUser() user: AuthContext) {
    return this.roles.list(user.orgId);
  }

  @Get("roles/:id")
  @Permissions("role:read")
  get(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.roles.get(user.orgId, id);
  }

  @Post("roles")
  @Permissions("role:manage")
  create(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(createRoleSchema)) body: CreateRoleInput) {
    return this.roles.create(user.orgId, user.sub, body);
  }

  @Patch("roles/:id/permissions")
  @Permissions("role:manage")
  updatePermissions(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateRolePermissionsSchema)) body: UpdateRolePermissionsInput) {
    return this.roles.updatePermissions(user.orgId, user.sub, id, body.permissionKeys);
  }

  @Get("permissions")
  @Permissions("role:read")
  permissions() {
    return this.roles.permissionsGrouped();
  }
}
