import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { S3Service } from "../../infra/storage/s3.service";
import { MEDIA_QUEUE } from "../../infra/queue/queue.module";
import type { PresignRequestInput } from "@nexusbuild/contracts";

const IMAGE_MIME_PREFIX = "image/";

@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly s3: S3Service,
    @InjectQueue(MEDIA_QUEUE) private readonly mediaQueue: Queue,
  ) {}

  async presign(orgId: string, uploaderId: string, input: PresignRequestInput) {
    const ext = input.filename.includes(".") ? input.filename.split(".").pop() : undefined;
    const storageKey = `${orgId}/${input.purpose.toLowerCase()}/${randomUUID()}${ext ? `.${ext}` : ""}`;

    const file = await this.prisma.fileObject.create({
      data: {
        orgId,
        purpose: input.purpose,
        status: "PENDING",
        originalName: input.filename,
        storageKey,
        mimeType: input.mime,
        sizeBytes: input.size,
        uploadedById: uploaderId,
        projectId: input.projectId,
        taskId: input.taskId,
        requestId: input.requestId,
        quotationId: input.quotationId,
        poId: input.poId,
        receiptId: input.receiptId,
        dailyReportId: input.dailyReportId,
        inspectionId: input.inspectionId,
        snagId: input.snagId,
        incidentId: input.incidentId,
        specialItemId: input.specialItemId,
        invoiceId: input.invoiceId,
        variationId: input.variationId,
        rfqId: input.rfqId,
      },
    });

    const uploadUrl = await this.s3.presignPut(storageKey, input.mime);
    return { fileId: file.id, uploadUrl };
  }

  async complete(orgId: string, fileId: string) {
    const file = await this.prisma.fileObject.findFirst({ where: { id: fileId, orgId } });
    if (!file) throw new NotFoundException({ code: "NOT_FOUND", message: "File not found" });

    try {
      const head = await this.s3.headObject(file.storageKey);
      const updated = await this.prisma.fileObject.update({
        where: { id: fileId },
        data: { status: "READY", sizeBytes: head.ContentLength ?? file.sizeBytes },
      });

      if (file.mimeType.startsWith(IMAGE_MIME_PREFIX)) {
        await this.mediaQueue.add("image-process", { fileId });
      }
      return updated;
    } catch {
      await this.prisma.fileObject.update({ where: { id: fileId }, data: { status: "FAILED" } });
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Upload could not be verified in storage" });
    }
  }

  async delete(orgId: string, uploaderId: string, isGlobal: boolean, fileId: string) {
    const file = await this.prisma.fileObject.findFirst({ where: { id: fileId, orgId, deletedAt: null } });
    if (!file) throw new NotFoundException({ code: "NOT_FOUND", message: "File not found" });
    if (!isGlobal && file.uploadedById !== uploaderId) {
      throw new ForbiddenException({ code: "INSUFFICIENT_PERMISSIONS", message: "You can only delete your own uploads" });
    }
    await this.prisma.fileObject.update({ where: { id: fileId }, data: { deletedAt: new Date() } });
  }

  async getUrl(orgId: string, fileId: string): Promise<{ url: string; variants: Record<string, string> | null }> {
    const file = await this.prisma.fileObject.findFirst({ where: { id: fileId, orgId, deletedAt: null } });
    if (!file) throw new NotFoundException({ code: "NOT_FOUND", message: "File not found" });

    const url = await this.s3.presignGet(file.storageKey);
    let variants: Record<string, string> | null = null;
    if (file.variants && typeof file.variants === "object") {
      const raw = file.variants as Record<string, string>;
      variants = {};
      for (const [size, key] of Object.entries(raw)) {
        variants[size] = await this.s3.presignGet(key);
      }
    }
    return { url, variants };
  }
}
