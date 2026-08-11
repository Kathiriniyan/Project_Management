import { Module } from "@nestjs/common";
import { ConfigModule } from "./config/config.module";
import { PrismaModule } from "./infra/prisma/prisma.module";
import { RedisModule } from "./infra/redis/redis.module";
import { QueueModule } from "./infra/queue/queue.module";
import { StorageModule } from "./infra/storage/storage.module";
import { RecalcModule } from "./infra/recalc/recalc.module";
import { MailModule } from "./infra/mail/mail.module";
import { CommonModule } from "./common/common.module";
import { MailProcessor } from "./infra/mail/mail.processor";
import { MediaProcessor } from "./infra/storage/media.processor";
import { RecalcProcessor } from "./infra/recalc/recalc.processor";
import { RemindersProcessor } from "./infra/reminders/reminders.processor";
import { ReminderSchedulerService } from "./infra/reminders/reminder-scheduler.service";
import { NotificationsWorkerModule } from "./modules/notifications/notifications-worker.module";
import { VendorsModule } from "./modules/vendors/vendors.module";
import { QuotationsModule } from "./modules/quotations/quotations.module";
import { FinanceModule } from "./modules/finance/finance.module";
import { DocumentsModule } from "./modules/documents/documents.module";
import { ApprovalsModule } from "./modules/approvals/approvals.module";

/**
 * Bootstrapped by src/worker.ts only — job processors live here, not in
 * AppModule, so they never run inside an API request-handling process.
 *
 * The feature modules below are imported for their nightly sweeps only
 * (vendor performance, quotation expiry, invoice overdue, document expiry).
 * Their controllers are never routed here: this process is created with
 * `NestFactory.createApplicationContext`, so no HTTP layer exists.
 */
@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    RedisModule,
    StorageModule,
    RecalcModule,
    MailModule,
    QueueModule,
    CommonModule,
    NotificationsWorkerModule,
    ApprovalsModule,
    VendorsModule,
    QuotationsModule,
    FinanceModule,
    DocumentsModule,
  ],
  providers: [MailProcessor, MediaProcessor, RecalcProcessor, RemindersProcessor, ReminderSchedulerService],
})
export class WorkerModule {}
