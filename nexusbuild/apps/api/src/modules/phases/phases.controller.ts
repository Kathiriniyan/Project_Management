import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { createPhaseSchema, reorderPhasesSchema, updatePhaseSchema, type CreatePhaseInput, type ReorderPhasesInput, type UpdatePhaseInput } from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { ProjectScoped } from "../../common/decorators/project-scoped.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { PhasesService } from "./phases.service";

@Controller()
export class PhasesController {
  constructor(private readonly phases: PhasesService) {}

  @Get("projects/:id/phases")
  @Permissions("project:read")
  @ProjectScoped("id")
  list(@Param("id") id: string) {
    return this.phases.list(id);
  }

  @Post("projects/:id/phases")
  @Permissions("phase:create")
  @ProjectScoped("id")
  create(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createPhaseSchema)) body: CreatePhaseInput) {
    return this.phases.create(user, id, body);
  }

  @Post("projects/:id/phases/reorder")
  @Permissions("phase:update")
  @ProjectScoped("id")
  reorder(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(reorderPhasesSchema)) body: ReorderPhasesInput) {
    return this.phases.reorder(user, id, body);
  }

  @Get("phases/:id")
  @Permissions("project:read")
  get(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.phases.getScoped(user, id);
  }

  @Patch("phases/:id")
  @Permissions("phase:update")
  update(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updatePhaseSchema)) body: UpdatePhaseInput) {
    return this.phases.update(user, id, body);
  }

  @Delete("phases/:id")
  @Permissions("phase:delete")
  @HttpCode(204)
  async delete(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    await this.phases.delete(user, id);
  }

  /** Reading a BOQ is a read: `boq:manage` gates editing the lines, not seeing them. */
  @Get("phases/:id/boq")
  @Permissions("budget:read")
  boq(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.phases.boq(user, id);
  }
}
