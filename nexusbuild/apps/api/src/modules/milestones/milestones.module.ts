import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { MilestonesController } from "./milestones.controller";
import { MilestonesService } from "./milestones.service";

@Module({
  imports: [AuditModule],
  controllers: [MilestonesController],
  providers: [MilestonesService],
})
export class MilestonesModule {}
