import { Global, Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { MembershipService } from "./services/membership.service";
import { CodeService } from "./services/code.service";
import { ProjectAccessService } from "./services/project-access.service";

/**
 * Cross-cutting providers needed by the global guards (JwtAuthGuard,
 * PermissionsGuard, ProjectScopeGuard) registered in AppModule. Global so
 * every feature module can also inject JwtService / MembershipService
 * without re-declaring the import chain.
 */
@Global()
@Module({
  imports: [JwtModule.register({})],
  providers: [MembershipService, CodeService, ProjectAccessService],
  exports: [JwtModule, MembershipService, CodeService, ProjectAccessService],
})
export class CommonModule {}
