import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { createMilestoneSchema, type CreateMilestoneInput } from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { ProjectScoped } from "../../common/decorators/project-scoped.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { MilestonesService } from "./milestones.service";

@Controller()
export class MilestonesController {
  constructor(private readonly milestones: MilestonesService) {}

  @Get("projects/:id/milestones")
  @Permissions("project:read")
  @ProjectScoped("id")
  list(@Param("id") id: string) {
    return this.milestones.list(id);
  }

  @Post("projects/:id/milestones")
  @Permissions("milestone:manage")
  @ProjectScoped("id")
  create(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createMilestoneSchema)) body: CreateMilestoneInput) {
    return this.milestones.create(user, id, body);
  }

  @Patch("milestones/:id/achieve")
  @Permissions("milestone:manage")
  achieve(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.milestones.achieve(user, id);
  }
}
