import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { PurchaseOrdersModule } from "../purchase-orders/purchase-orders.module";
import { MaterialRequestsModule } from "../material-requests/material-requests.module";
import { QuotationsController } from "./quotations.controller";
import { QuotationsService } from "./quotations.service";

@Module({
  imports: [AuditModule, PurchaseOrdersModule, MaterialRequestsModule],
  controllers: [QuotationsController],
  providers: [QuotationsService],
  exports: [QuotationsService],
})
export class QuotationsModule {}
