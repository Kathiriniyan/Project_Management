import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Job } from "bullmq";
import * as nodemailer from "nodemailer";
import { MAIL_QUEUE } from "../queue/queue.module";
import type { MailJobData } from "./mail.service";

/**
 * Runs in the worker process (src/worker.ts), never on an API request
 * thread. Driver is swappable via MAIL_DRIVER — `log` just logs the
 * rendered email (used in local dev without SMTP configured), `smtp`
 * sends through nodemailer.
 */
@Processor(MAIL_QUEUE)
export class MailProcessor extends WorkerHost {
  private readonly logger = new Logger(MailProcessor.name);

  constructor(private readonly config: ConfigService) {
    super();
  }

  async process(job: Job<MailJobData>): Promise<void> {
    const { to, mail } = job.data;
    const driver = this.config.get<string>("MAIL_DRIVER");

    if (driver === "smtp") {
      const transport = nodemailer.createTransport({
        host: this.config.get<string>("MAIL_HOST"),
        port: this.config.get<number>("MAIL_PORT"),
        auth: this.config.get<string>("MAIL_USER") ? { user: this.config.get<string>("MAIL_USER"), pass: this.config.get<string>("MAIL_PASSWORD") } : undefined,
      });
      await transport.sendMail({
        from: this.config.get<string>("MAIL_FROM"),
        replyTo: this.config.get<string>("MAIL_REPLY_TO"),
        to,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      });
      return;
    }

    // "log" driver (and fallback) — never silently drop mail in dev/test.
    this.logger.log(`✉ [${driver}] to=${to} subject="${mail.subject}"\n${mail.text}`);
  }
}
