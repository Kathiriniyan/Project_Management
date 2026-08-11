import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { REMINDERS_QUEUE } from "../queue/queue.module";

/**
 * Registers BullMQ *repeatable* jobs — not @nestjs/schedule's @Cron,
 * which would fire once per API replica. A repeatable job with a fixed
 * jobId is deduped by BullMQ itself, so calling this on every worker
 * boot is safe and produces exactly one scheduled execution.
 */
@Injectable()
export class ReminderSchedulerService implements OnModuleInit {
  private readonly logger = new Logger(ReminderSchedulerService.name);

  constructor(@InjectQueue(REMINDERS_QUEUE) private readonly queue: Queue) {}

  async onModuleInit() {
    await this.queue.add("task-due-soon", {}, { repeat: { pattern: "0 7 * * *" }, jobId: "task-due-soon" });
    await this.queue.add("task-overdue", {}, { repeat: { pattern: "30 7 * * *" }, jobId: "task-overdue" });
    await this.queue.add("daily-digest", {}, { repeat: { pattern: "0 18 * * *" }, jobId: "daily-digest" });
    await this.queue.add("nightly-maintenance", {}, { repeat: { pattern: "0 2 * * *" }, jobId: "nightly-maintenance" });
    this.logger.log("Reminder cron jobs registered (task-due-soon 07:00, task-overdue 07:30, daily-digest 18:00, nightly-maintenance 02:00)");
  }
}
