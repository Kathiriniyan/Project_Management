import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { QuotationsModule } from "../quotations/quotations.module";
import { MaterialRequestsModule } from "../material-requests/material-requests.module";
import { RfqController } from "./rfq.controller";
import { RfqService } from "./rfq.service";

@Module({
  imports: [AuditModule, QuotationsModule, MaterialRequestsModule],
  controllers: [RfqController],
  providers: [RfqService],
  exports: [RfqService],
})
export class RfqModule {}
