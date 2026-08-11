import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { createTimeLogSchema, type CreateTimeLogInput } from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { ProjectScoped } from "../../common/decorators/project-scoped.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { TimeLogsService } from "./time-logs.service";

@Controller()
export class TimeLogsController {
  constructor(private readonly timeLogs: TimeLogsService) {}

  @Post("projects/:id/time-logs")
  @Permissions("time_log:create")
  @ProjectScoped("id")
  create(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createTimeLogSchema)) body: CreateTimeLogInput) {
    return this.timeLogs.create(user, id, body);
  }

  @Get("projects/:id/time-logs")
  @Permissions("time_log:create")
  @ProjectScoped("id")
  list(@Param("id") id: string) {
    return this.timeLogs.list(id);
  }

  @Patch("time-logs/:id/approve")
  @Permissions("time_log:approve")
  approve(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.timeLogs.approve(user, id);
  }
}
