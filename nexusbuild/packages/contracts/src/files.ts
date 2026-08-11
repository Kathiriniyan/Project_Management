import { z } from "zod";

export const FILE_PURPOSES = [
  "AVATAR",
  "PROJECT_COVER",
  "PROGRESS_PHOTO",
  "MATERIAL_IMAGE",
  "DOCUMENT",
  "QUOTATION_ATTACHMENT",
  "RECEIPT_PROOF",
  "INSPECTION_PHOTO",
  "SNAG_PHOTO",
  "INCIDENT_PHOTO",
] as const;

export const presignRequestSchema = z.object({
  purpose: z.enum(FILE_PURPOSES),
  filename: z.string().min(1),
  mime: z.string().min(1),
  size: z.number().int().positive(),
  projectId: z.string().uuid().optional(),
  taskId: z.string().uuid().optional(),
  requestId: z.string().uuid().optional(),
  quotationId: z.string().uuid().optional(),
  poId: z.string().uuid().optional(),
  receiptId: z.string().uuid().optional(),
  dailyReportId: z.string().uuid().optional(),
  inspectionId: z.string().uuid().optional(),
  snagId: z.string().uuid().optional(),
  incidentId: z.string().uuid().optional(),
  specialItemId: z.string().uuid().optional(),
  invoiceId: z.string().uuid().optional(),
  variationId: z.string().uuid().optional(),
  rfqId: z.string().uuid().optional(),
});
export type PresignRequestInput = z.infer<typeof presignRequestSchema>;

export interface PresignResponseDto {
  fileId: string;
  uploadUrl: string;
  fields?: Record<string, string>;
}
