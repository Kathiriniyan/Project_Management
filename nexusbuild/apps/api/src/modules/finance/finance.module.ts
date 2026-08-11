import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { FinanceController } from "./finance.controller";
import { BudgetsService } from "./budgets.service";
import { CostsService } from "./costs.service";
import { VariationsService } from "./variations.service";
import { InvoicesService } from "./invoices.service";

@Module({
  imports: [AuditModule],
  controllers: [FinanceController],
  providers: [BudgetsService, CostsService, VariationsService, InvoicesService],
  exports: [BudgetsService, CostsService, InvoicesService],
})
export class FinanceModule {}
