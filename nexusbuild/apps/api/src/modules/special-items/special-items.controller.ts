import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import {
  createSpecialItemSchema,
  promoteSpecialItemSchema,
  updateSpecialItemSchema,
  type CreateSpecialItemInput,
  type PromoteSpecialItemInput,
  type UpdateSpecialItemInput,
} from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { ProjectScoped } from "../../common/decorators/project-scoped.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { SpecialItemsService } from "./special-items.service";

@Controller()
export class SpecialItemsController {
  constructor(private readonly items: SpecialItemsService) {}

  @Get("special-items")
  @Permissions("special_item:read")
  list(@CurrentUser() user: AuthContext, @Query("page") page = "1", @Query("limit") limit = "20", @Query("q") q?: string) {
    return this.items.list(user, { page: Number(page), limit: Number(limit), q });
  }

  @Get("projects/:id/special-items")
  @Permissions("special_item:read")
  @ProjectScoped("id")
  listForProject(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.items.listForProject(user, id);
  }

  @Post("projects/:id/special-items")
  @Permissions("special_item:create")
  @ProjectScoped("id")
  create(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createSpecialItemSchema)) body: CreateSpecialItemInput) {
    return this.items.create(user, id, body);
  }

  @Get("special-items/:id")
  @Permissions("special_item:read")
  get(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.items.get(user, id);
  }

  @Patch("special-items/:id")
  @Permissions("special_item:update")
  update(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateSpecialItemSchema)) body: UpdateSpecialItemInput) {
    return this.items.update(user, id, body);
  }

  @Delete("special-items/:id")
  @Permissions("special_item:update")
  @HttpCode(204)
  async delete(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    await this.items.delete(user, id);
  }

  @Post("special-items/:id/promote")
  @Permissions("special_item:promote_to_catalog")
  promote(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(promoteSpecialItemSchema)) body: PromoteSpecialItemInput) {
    return this.items.promote(user, id, body);
  }
}
