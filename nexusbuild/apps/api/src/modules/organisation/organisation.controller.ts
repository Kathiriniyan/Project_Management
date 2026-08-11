import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { createDepartmentSchema, updateOrganisationSchema, type CreateDepartmentInput, type UpdateOrganisationInput } from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { OrganisationService } from "./organisation.service";

@Controller()
export class OrganisationController {
  constructor(private readonly org: OrganisationService) {}

  @Get("organisation")
  get(@CurrentUser() user: AuthContext) {
    return this.org.get(user.orgId);
  }

  @Patch("organisation")
  @Permissions("settings:manage")
  update(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(updateOrganisationSchema)) body: UpdateOrganisationInput) {
    return this.org.update(user.orgId, user.sub, body);
  }

  @Get("departments")
  listDepartments(@CurrentUser() user: AuthContext) {
    return this.org.listDepartments(user.orgId);
  }

  @Post("departments")
  @Permissions("settings:manage")
  createDepartment(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(createDepartmentSchema)) body: CreateDepartmentInput) {
    return this.org.createDepartment(user.orgId, user.sub, body);
  }

  @Delete("departments/:id")
  @Permissions("settings:manage")
  deleteDepartment(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.org.deleteDepartment(user.orgId, user.sub, id);
  }

  @Get("settings/:key")
  @Permissions("settings:manage")
  getSetting(@CurrentUser() user: AuthContext, @Param("key") key: string) {
    return this.org.getSetting(user.orgId, key);
  }

  @Post("settings/:key")
  @Permissions("settings:manage")
  setSetting(@CurrentUser() user: AuthContext, @Param("key") key: string, @Body() body: { value: unknown }) {
    return this.org.setSetting(user.orgId, user.sub, key, body.value);
  }
}
