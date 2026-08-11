import { Global, Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { ConfigService } from "@nestjs/config";

export const MAIL_QUEUE = "mail";
export const MEDIA_QUEUE = "media";
export const RECALC_QUEUE = "recalc";
export const REMINDERS_QUEUE = "reminders";

/**
 * Global BullMQ registration. Jobs are processed by the standalone worker
 * process (src/worker.ts), never on an API request thread.
 */
@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: { url: config.get<string>("REDIS_URL") },
        prefix: `${config.get<string>("REDIS_PREFIX")}:bull`,
      }),
    }),
    BullModule.registerQueue(
      {
        name: MAIL_QUEUE,
        defaultJobOptions: { attempts: 5, backoff: { type: "exponential", delay: 5_000 }, removeOnComplete: 500, removeOnFail: 1000 },
      },
      {
        name: MEDIA_QUEUE,
        defaultJobOptions: { attempts: 3, backoff: { type: "exponential", delay: 3_000 }, removeOnComplete: 500, removeOnFail: 1000 },
      },
      {
        name: RECALC_QUEUE,
        defaultJobOptions: { attempts: 3, removeOnComplete: 200, removeOnFail: 500 },
      },
      {
        name: REMINDERS_QUEUE,
        defaultJobOptions: { attempts: 3, removeOnComplete: 200, removeOnFail: 500 },
      },
    ),
  ],
  exports: [BullModule],
})
export class QueueModule {}
