import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { OrganisationController } from "./organisation.controller";
import { OrganisationService } from "./organisation.service";

@Module({
  imports: [AuditModule],
  controllers: [OrganisationController],
  providers: [OrganisationService],
})
export class OrganisationModule {}
