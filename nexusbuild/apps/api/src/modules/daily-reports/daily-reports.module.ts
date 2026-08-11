import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { DailyReportsController } from "./daily-reports.controller";
import { DailyReportsService } from "./daily-reports.service";

@Module({
  imports: [AuditModule],
  controllers: [DailyReportsController],
  providers: [DailyReportsService],
})
export class DailyReportsModule {}
