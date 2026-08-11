import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { ApprovalsModule } from "../approvals/approvals.module";
import { ReportsController } from "./reports.controller";
import { ReportsService } from "./reports.service";
import { DashboardService } from "./dashboard.service";
import { SearchService } from "../search/search.service";

@Module({
  imports: [AuditModule, ApprovalsModule],
  controllers: [ReportsController],
  providers: [ReportsService, DashboardService, SearchService],
  exports: [ReportsService, DashboardService, SearchService],
})
export class ReportsModule {}
