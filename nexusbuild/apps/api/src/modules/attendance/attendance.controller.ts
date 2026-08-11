import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { markAttendanceSchema, selfCheckinSchema, type MarkAttendanceInput, type SelfCheckinInput } from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { ProjectScoped } from "../../common/decorators/project-scoped.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { AttendanceService } from "./attendance.service";

@Controller()
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Post("projects/:id/attendance")
  @Permissions("attendance:mark")
  @ProjectScoped("id")
  mark(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(markAttendanceSchema)) body: MarkAttendanceInput) {
    return this.attendance.mark(user, id, body);
  }

  @Get("projects/:id/attendance")
  @Permissions("attendance:read")
  @ProjectScoped("id")
  read(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.attendance.read(user, id);
  }

  @Get("projects/:id/attendance/grid")
  @Permissions("attendance:read")
  @ProjectScoped("id")
  grid(@Param("id") id: string, @Query("year") year: string, @Query("month") month: string) {
    return this.attendance.monthlyGrid(id, Number(year), Number(month));
  }

  @Post("attendance/checkin")
  @Permissions("attendance:self_checkin")
  checkin(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(selfCheckinSchema)) body: SelfCheckinInput) {
    return this.attendance.selfCheckin(user, body);
  }

  @Post("attendance/checkout")
  @Permissions("attendance:self_checkin")
  checkout(@CurrentUser() user: AuthContext, @Body() body: { projectId: string }) {
    return this.attendance.selfCheckout(user, body.projectId);
  }
}
