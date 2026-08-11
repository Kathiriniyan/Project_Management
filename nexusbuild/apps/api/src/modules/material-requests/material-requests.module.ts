import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { ApprovalsModule } from "../approvals/approvals.module";
import { MaterialRequestsController } from "./material-requests.controller";
import { MaterialRequestsService } from "./material-requests.service";

@Module({
  imports: [AuditModule, ApprovalsModule],
  controllers: [MaterialRequestsController],
  providers: [MaterialRequestsService],
  exports: [MaterialRequestsService],
})
export class MaterialRequestsModule {}
