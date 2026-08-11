import { Global, Module } from "@nestjs/common";
import { QueueModule } from "../queue/queue.module";
import { MailService } from "./mail.service";

/**
 * Producer side only — enqueues jobs. The processor (MailProcessor) is
 * registered separately in WorkerModule so job execution happens only in
 * the standalone worker process, never on an API request thread.
 */
@Global()
@Module({
  imports: [QueueModule],
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
