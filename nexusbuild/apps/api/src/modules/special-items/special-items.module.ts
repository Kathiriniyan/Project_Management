import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { SpecialItemsController } from "./special-items.controller";
import { SpecialItemsService } from "./special-items.service";

@Module({
  imports: [AuditModule],
  controllers: [SpecialItemsController],
  providers: [SpecialItemsService],
  exports: [SpecialItemsService],
})
export class SpecialItemsModule {}
