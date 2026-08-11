import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { Logger } from "@nestjs/common";
import { WorkerModule } from "./worker.module";

/**
 * Standalone job-processor entrypoint (no HTTP listener). Same codebase,
 * separate process — email, thumbnails, reports, and cron jobs must not
 * block request threads on the API replicas. Queue processors are
 * registered as they're added (see the `mail` module for the first one).
 */
async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  Logger.log("NEXUS BUILD worker started", "Worker");
}

bootstrap();
