import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import {
  blacklistVendorSchema,
  createVendorContactSchema,
  createVendorSchema,
  rateVendorSchema,
  updateVendorSchema,
  type BlacklistVendorInput,
  type CreateVendorContactInput,
  type CreateVendorInput,
  type RateVendorInput,
  type UpdateVendorInput,
} from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { VendorsService } from "./vendors.service";

@Controller("vendors")
export class VendorsController {
  constructor(private readonly vendors: VendorsService) {}

  @Get()
  @Permissions("vendor:read")
  list(
    @CurrentUser() user: AuthContext,
    @Query("page") page = "1",
    @Query("limit") limit = "20",
    @Query("q") q?: string,
    @Query("status") status?: string,
    @Query("category") category?: string,
  ) {
    return this.vendors.list(user, { page: Number(page), limit: Number(limit), q, status, category });
  }

  @Post()
  @Permissions("vendor:create")
  create(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(createVendorSchema)) body: CreateVendorInput) {
    return this.vendors.create(user, body);
  }

  @Get(":id")
  @Permissions("vendor:read")
  get(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.vendors.get(user, id);
  }

  @Patch(":id")
  @Permissions("vendor:update")
  update(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateVendorSchema)) body: UpdateVendorInput) {
    return this.vendors.update(user, id, body);
  }

  @Delete(":id")
  @Permissions("vendor:update")
  @HttpCode(204)
  async delete(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    await this.vendors.delete(user, id);
  }

  @Get(":id/performance")
  @Permissions("vendor:read")
  performance(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.vendors.performance(user, id);
  }

  @Get(":id/materials")
  @Permissions("vendor:read")
  materials(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.vendors.materials(user, id);
  }

  @Post(":id/rate")
  @Permissions("vendor:rate")
  rate(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(rateVendorSchema)) body: RateVendorInput) {
    return this.vendors.rate(user, id, body);
  }

  @Post(":id/blacklist")
  @Permissions("vendor:blacklist")
  blacklist(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(blacklistVendorSchema)) body: BlacklistVendorInput) {
    return this.vendors.blacklist(user, id, body);
  }

  @Post(":id/contacts")
  @Permissions("vendor:update")
  addContact(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createVendorContactSchema)) body: CreateVendorContactInput) {
    return this.vendors.addContact(user, id, body);
  }

  @Delete(":id/contacts/:contactId")
  @Permissions("vendor:update")
  @HttpCode(204)
  async removeContact(@CurrentUser() user: AuthContext, @Param("id") id: string, @Param("contactId") contactId: string) {
    await this.vendors.removeContact(user, id, contactId);
  }
}
