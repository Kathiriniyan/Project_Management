import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import { Job } from "bullmq";
import sharp from "sharp";
import { encode } from "blurhash";
import { PrismaService } from "../prisma/prisma.service";
import { S3Service } from "./s3.service";
import { MEDIA_QUEUE } from "../queue/queue.module";

const VARIANTS: Record<string, number> = { thumb: 200, md: 800, lg: 1600 };

@Processor(MEDIA_QUEUE)
export class MediaProcessor extends WorkerHost {
  private readonly logger = new Logger(MediaProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly s3: S3Service,
  ) {
    super();
  }

  async process(job: Job<{ fileId: string }>): Promise<void> {
    const { fileId } = job.data;
    const file = await this.prisma.fileObject.findUnique({ where: { id: fileId } });
    if (!file) return;

    const original = await this.s3.getObjectBuffer(file.storageKey);
    const meta = await sharp(original).metadata();

    const variants: Record<string, string> = {};
    for (const [name, width] of Object.entries(VARIANTS)) {
      if ((meta.width ?? 0) <= width) continue;
      const resized = await sharp(original).resize({ width }).jpeg({ quality: 82 }).toBuffer();
      const key = file.storageKey.replace(/(\.[^./]+)?$/, `-${name}.jpg`);
      await this.s3.putObjectBuffer(key, resized, "image/jpeg");
      variants[name] = key;
    }

    let blurhash: string | undefined;
    try {
      const { data, info } = await sharp(original).raw().ensureAlpha().resize(32, 32, { fit: "inside" }).toBuffer({ resolveWithObject: true });
      blurhash = encode(new Uint8ClampedArray(data), info.width, info.height, 4, 4);
    } catch (err) {
      this.logger.warn(`blurhash failed for ${fileId}: ${(err as Error).message}`);
    }

    await this.prisma.fileObject.update({
      where: { id: fileId },
      data: { width: meta.width, height: meta.height, variants, blurhash },
    });
  }
}
