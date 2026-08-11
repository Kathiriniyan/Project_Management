import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Job } from "bullmq";
import { RECALC_QUEUE } from "../queue/queue.module";
import { RecalcService } from "./recalc.service";

interface RecalcJobData {
  type: "project" | "phase";
  id: string;
}

@Processor(RECALC_QUEUE)
export class RecalcProcessor extends WorkerHost {
  constructor(private readonly recalc: RecalcService) {
    super();
  }

  async process(job: Job<RecalcJobData>): Promise<void> {
    if (job.data.type === "project") await this.recalc.recalculateProject(job.data.id);
    if (job.data.type === "phase") await this.recalc.recalculatePhase(job.data.id);
  }
}
