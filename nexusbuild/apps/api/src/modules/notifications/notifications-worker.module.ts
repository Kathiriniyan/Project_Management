import { Global, Module } from "@nestjs/common";
import { NotificationsService } from "./notifications.service";

/**
 * Worker-side counterpart to NotificationsModule.
 *
 * The full module also declares NotificationsGateway, which binds Socket.IO to
 * an HTTP server the worker process doesn't have. This provides the service
 * alone — and globally, so feature modules pulled into the worker for their
 * nightly sweeps can resolve it exactly as they do under AppModule.
 * NotificationsService takes the gateway as @Optional(), so dispatch() here
 * degrades to DB + mail, which is all a cron job needs.
 */
@Global()
@Module({
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsWorkerModule {}
