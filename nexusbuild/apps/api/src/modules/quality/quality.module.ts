import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { QualityController } from "./quality.controller";
import { InspectionsService } from "./inspections.service";
import { SnagsService } from "./snags.service";
import { IncidentsService } from "./incidents.service";
import { EquipmentService } from "./equipment.service";

@Module({
  imports: [AuditModule],
  controllers: [QualityController],
  providers: [InspectionsService, SnagsService, IncidentsService, EquipmentService],
  exports: [InspectionsService, SnagsService, IncidentsService, EquipmentService],
})
export class QualityModule {}
