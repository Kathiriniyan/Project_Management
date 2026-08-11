import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { createDailyReportSchema, type CreateDailyReportInput } from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { ProjectScoped } from "../../common/decorators/project-scoped.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { DailyReportsService } from "./daily-reports.service";

@Controller("projects/:id/daily-reports")
export class DailyReportsController {
  constructor(private readonly dailyReports: DailyReportsService) {}

  @Get()
  @Permissions("daily_report:read")
  @ProjectScoped("id")
  list(@Param("id") id: string) {
    return this.dailyReports.list(id);
  }

  @Post()
  @Permissions("daily_report:create")
  @ProjectScoped("id")
  create(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createDailyReportSchema)) body: CreateDailyReportInput) {
    return this.dailyReports.create(user, id, body);
  }
}
