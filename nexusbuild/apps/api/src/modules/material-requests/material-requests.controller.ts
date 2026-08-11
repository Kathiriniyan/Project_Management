import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import {
  approveRequestSchema,
  createMaterialRequestSchema,
  rejectRequestSchema,
  updateMaterialRequestSchema,
  type ApproveRequestInput,
  type CreateMaterialRequestInput,
  type RejectRequestInput,
  type UpdateMaterialRequestInput,
} from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { ProjectScoped } from "../../common/decorators/project-scoped.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { MaterialRequestsService } from "./material-requests.service";

@Controller()
export class MaterialRequestsController {
  constructor(private readonly requests: MaterialRequestsService) {}

  @Get("material-requests")
  @Permissions("material_request:read")
  list(
    @CurrentUser() user: AuthContext,
    @Query("page") page = "1",
    @Query("limit") limit = "20",
    @Query("projectId") projectId?: string,
    @Query("status") status?: string,
    @Query("q") q?: string,
    @Query("mine") mine?: string,
  ) {
    return this.requests.list(user, { page: Number(page), limit: Number(limit), projectId, status, q, mine: mine === "true" });
  }

  @Get("projects/:id/material-requests")
  @Permissions("material_request:read")
  @ProjectScoped("id")
  listForProject(@CurrentUser() user: AuthContext, @Param("id") id: string, @Query("page") page = "1", @Query("limit") limit = "50") {
    return this.requests.list(user, { page: Number(page), limit: Number(limit), projectId: id });
  }

  @Post("projects/:id/material-requests")
  @Permissions("material_request:create")
  @ProjectScoped("id")
  create(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createMaterialRequestSchema)) body: CreateMaterialRequestInput) {
    return this.requests.create(user, id, body);
  }

  @Get("material-requests/:id")
  @Permissions("material_request:read")
  get(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.requests.get(user, id);
  }

  @Patch("material-requests/:id")
  @Permissions("material_request:update")
  update(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateMaterialRequestSchema)) body: UpdateMaterialRequestInput) {
    return this.requests.update(user, id, body);
  }

  @Delete("material-requests/:id")
  @Permissions("material_request:update")
  @HttpCode(204)
  async delete(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    await this.requests.delete(user, id);
  }

  @Post("material-requests/:id/submit")
  @Permissions("material_request:submit")
  submit(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.requests.submit(user, id);
  }

  @Post("material-requests/:id/approve")
  @Permissions("material_request:approve")
  approve(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(approveRequestSchema)) body: ApproveRequestInput) {
    return this.requests.approve(user, id, body);
  }

  @Post("material-requests/:id/reject")
  @Permissions("material_request:reject")
  reject(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(rejectRequestSchema)) body: RejectRequestInput) {
    return this.requests.reject(user, id, body);
  }

  @Post("material-requests/:id/cancel")
  @Permissions("material_request:cancel")
  cancel(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.requests.cancel(user, id);
  }
}
