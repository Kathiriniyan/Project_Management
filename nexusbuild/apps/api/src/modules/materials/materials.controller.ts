import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import {
  createMaterialCategorySchema,
  createMaterialSchema,
  importMaterialsSchema,
  updateMaterialSchema,
  type CreateMaterialCategoryInput,
  type CreateMaterialInput,
  type ImportMaterialsInput,
  type UpdateMaterialInput,
} from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { MaterialsService } from "./materials.service";

@Controller()
export class MaterialsController {
  constructor(private readonly materials: MaterialsService) {}

  // ─── Categories ─────────────────────────────────────────────────────────

  @Get("material-categories")
  @Permissions("material:read")
  listCategories(@CurrentUser() user: AuthContext) {
    return this.materials.listCategories(user);
  }

  @Post("material-categories")
  @Permissions("material:create")
  createCategory(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(createMaterialCategorySchema)) body: CreateMaterialCategoryInput) {
    return this.materials.createCategory(user, body);
  }

  @Delete("material-categories/:id")
  @Permissions("material:delete")
  @HttpCode(204)
  async deleteCategory(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    await this.materials.deleteCategory(user, id);
  }

  // ─── Materials ──────────────────────────────────────────────────────────

  @Get("materials")
  @Permissions("material:read")
  list(
    @CurrentUser() user: AuthContext,
    @Query("page") page = "1",
    @Query("limit") limit = "20",
    @Query("q") q?: string,
    @Query("categoryId") categoryId?: string,
    @Query("vendorId") vendorId?: string,
  ) {
    return this.materials.list(user, { page: Number(page), limit: Number(limit), q, categoryId, vendorId });
  }

  @Get("materials/low-stock")
  @Permissions("material:read")
  lowStock(@CurrentUser() user: AuthContext) {
    return this.materials.lowStock(user);
  }

  @Get("materials/import-template")
  @Permissions("material:create")
  importTemplate() {
    return { csv: this.materials.importTemplate() };
  }

  @Post("materials/import")
  @Permissions("material:create")
  import(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(importMaterialsSchema)) body: ImportMaterialsInput) {
    return this.materials.importCsv(user, body);
  }

  @Post("materials")
  @Permissions("material:create")
  create(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(createMaterialSchema)) body: CreateMaterialInput) {
    return this.materials.create(user, body);
  }

  @Get("materials/:id")
  @Permissions("material:read")
  get(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.materials.get(user, id);
  }

  @Patch("materials/:id")
  @Permissions("material:update")
  update(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateMaterialSchema)) body: UpdateMaterialInput) {
    return this.materials.update(user, id, body);
  }

  @Delete("materials/:id")
  @Permissions("material:delete")
  @HttpCode(204)
  async delete(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    await this.materials.delete(user, id);
  }
}
