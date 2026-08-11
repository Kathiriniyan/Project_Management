import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, NestFastifyApplication } from "@nestjs/platform-fastify";
import { IoAdapter } from "@nestjs/platform-socket.io";
import { ConfigService } from "@nestjs/config";
import { Logger } from "@nestjs/common";
import fastifyCookie from "@fastify/cookie";
import fastifyHelmet from "@fastify/helmet";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter({ trustProxy: true }));

  const config = app.get(ConfigService);

  await app.register(fastifyCookie);
  await app.register(fastifyHelmet, { contentSecurityPolicy: false });
  app.useWebSocketAdapter(new IoAdapter(app));

  app.enableCors({
    origin: config.get<string>("CORS_ORIGINS")!.split(","),
    credentials: true,
  });

  app.enableShutdownHooks();

  const port = config.get<number>("PORT")!;
  await app.listen(port, "0.0.0.0");
  Logger.log(`NEXUS BUILD API listening on :${port}`, "Bootstrap");
}

bootstrap();
