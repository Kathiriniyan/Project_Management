import { Injectable } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { MAIL_QUEUE } from "../queue/queue.module";
import type { RenderedMail } from "./templates";

export interface MailJobData {
  to: string;
  mail: RenderedMail;
}

@Injectable()
export class MailService {
  constructor(@InjectQueue(MAIL_QUEUE) private readonly queue: Queue<MailJobData>) {}

  async send(to: string, mail: RenderedMail): Promise<void> {
    await this.queue.add("send-email", { to, mail });
  }
}
