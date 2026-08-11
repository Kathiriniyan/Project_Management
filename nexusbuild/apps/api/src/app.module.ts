import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { ConfigModule } from "./config/config.module";
import { PrismaModule } from "./infra/prisma/prisma.module";
import { RedisModule } from "./infra/redis/redis.module";
import { CommonModule } from "./common/common.module";
import { MailModule } from "./infra/mail/mail.module";
import { StorageModule } from "./infra/storage/storage.module";
import { RecalcModule } from "./infra/recalc/recalc.module";
import { JwtAuthGuard } from "./common/guards/jwt-auth.guard";
import { MustChangePasswordGuard } from "./common/guards/must-change-password.guard";
import { PermissionsGuard } from "./common/guards/permissions.guard";
import { ProjectScopeGuard } from "./common/guards/project-scope.guard";
import { RequestIdInterceptor } from "./common/interceptors/request-id.interceptor";
import { TransformInterceptor } from "./common/interceptors/transform.interceptor";
import { TimeoutInterceptor } from "./common/interceptors/timeout.interceptor";
import { AuditInterceptor } from "./common/interceptors/audit.interceptor";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";
import { PrismaExceptionFilter } from "./common/filters/prisma-exception.filter";
import { BootstrapModule } from "./bootstrap/bootstrap.module";
import { AuditModule } from "./modules/audit/audit.module";
import { AuthModule } from "./modules/auth/auth.module";
import { HealthModule } from "./modules/health/health.module";
import { InvitationsModule } from "./modules/invitations/invitations.module";
import { RolesModule } from "./modules/roles/roles.module";
import { UsersModule } from "./modules/users/users.module";
import { OrganisationModule } from "./modules/organisation/organisation.module";
import { FilesModule } from "./modules/files/files.module";
import { ProjectsModule } from "./modules/projects/projects.module";
import { PhasesModule } from "./modules/phases/phases.module";
import { MilestonesModule } from "./modules/milestones/milestones.module";
import { TasksModule } from "./modules/tasks/tasks.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { AttendanceModule } from "./modules/attendance/attendance.module";
import { TimeLogsModule } from "./modules/time-logs/time-logs.module";
import { DailyReportsModule } from "./modules/daily-reports/daily-reports.module";
import { VendorsModule } from "./modules/vendors/vendors.module";
import { MaterialsModule } from "./modules/materials/materials.module";
import { SpecialItemsModule } from "./modules/special-items/special-items.module";
import { ApprovalsModule } from "./modules/approvals/approvals.module";
import { MaterialRequestsModule } from "./modules/material-requests/material-requests.module";
import { InventoryModule } from "./modules/inventory/inventory.module";
import { PurchaseOrdersModule } from "./modules/purchase-orders/purchase-orders.module";
import { QuotationsModule } from "./modules/quotations/quotations.module";
import { RfqModule } from "./modules/rfq/rfq.module";
import { FinanceModule } from "./modules/finance/finance.module";
import { QualityModule } from "./modules/quality/quality.module";
import { DocumentsModule } from "./modules/documents/documents.module";
import { ReportsModule } from "./modules/reports/reports.module";

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    RedisModule,
    CommonModule,
    MailModule,
    StorageModule,
    RecalcModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    BootstrapModule,
    AuditModule,
    AuthModule,
    InvitationsModule,
    RolesModule,
    UsersModule,
    OrganisationModule,
    FilesModule,
    ProjectsModule,
    PhasesModule,
    MilestonesModule,
    TasksModule,
    NotificationsModule,
    AttendanceModule,
    TimeLogsModule,
    DailyReportsModule,
    VendorsModule,
    MaterialsModule,
    SpecialItemsModule,
    ApprovalsModule,
    MaterialRequestsModule,
    InventoryModule,
    PurchaseOrdersModule,
    QuotationsModule,
    RfqModule,
    FinanceModule,
    QualityModule,
    DocumentsModule,
    ReportsModule,
    HealthModule,
  ],
  providers: [
    // Guard order matters: JwtAuthGuard populates req.user first, then the
    // rest can rely on it being present.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: MustChangePasswordGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: ProjectScopeGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Registration order = outermost → innermost. AuditInterceptor must sit
    // closer to the controller than TransformInterceptor so it sees the raw
    // entity (e.g. `result.id`) before Transform wraps it in {success,data}.
    { provide: APP_INTERCEPTOR, useClass: RequestIdInterceptor },
    { provide: APP_INTERCEPTOR, useClass: TimeoutInterceptor },
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
