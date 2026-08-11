import { z } from "zod";

export const MATERIAL_UNITS = ["PCS", "KG", "TON", "M", "M2", "M3", "LITRE", "BAG", "ROLL", "BUNDLE", "LUMP_SUM", "HOUR", "DAY"] as const;
export const VENDOR_STATUSES = ["ACTIVE", "INACTIVE", "BLACKLISTED", "PENDING_APPROVAL"] as const;
export const REQUEST_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "PENDING_APPROVAL",
  "APPROVED",
  "REJECTED",
  "RFQ_ISSUED",
  "QUOTED",
  "ORDERED",
  "PARTIALLY_DELIVERED",
  "DELIVERED",
  "CANCELLED",
] as const;
export const RFQ_STATUSES = ["DRAFT", "SENT", "CLOSED", "AWARDED", "CANCELLED"] as const;
export const QUOTATION_STATUSES = ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "SHORTLISTED", "AWARDED", "REJECTED", "EXPIRED"] as const;
export const PO_STATUSES = ["DRAFT", "ISSUED", "ACKNOWLEDGED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED", "CLOSED"] as const;
export const MOVEMENT_TYPES = ["IN", "OUT", "ADJUSTMENT", "TRANSFER", "WASTAGE", "RETURN"] as const;

// ─── Vendors ──────────────────────────────────────────────────────────────

export const createVendorSchema = z.object({
  companyName: z.string().min(1),
  contactPerson: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  altPhone: z.string().optional(),
  website: z.string().url().optional(),
  addressLine1: z.string().optional(),
  city: z.string().optional(),
  country: z.string().optional(),
  taxId: z.string().optional(),
  categories: z.array(z.string()).default([]),
  paymentTerms: z.string().optional(),
  creditLimit: z.coerce.number().nonnegative().optional(),
  notes: z.string().optional(),
  logoFileId: z.string().uuid().optional(),
});
export type CreateVendorInput = z.infer<typeof createVendorSchema>;

export const updateVendorSchema = createVendorSchema.partial().extend({
  status: z.enum(VENDOR_STATUSES).optional(),
});
export type UpdateVendorInput = z.infer<typeof updateVendorSchema>;

export const rateVendorSchema = z.object({
  score: z.coerce.number().min(1).max(5),
  comment: z.string().optional(),
});
export type RateVendorInput = z.infer<typeof rateVendorSchema>;

export const blacklistVendorSchema = z.object({ reason: z.string().min(1) });
export type BlacklistVendorInput = z.infer<typeof blacklistVendorSchema>;

export const createVendorContactSchema = z.object({
  name: z.string().min(1),
  role: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  isPrimary: z.boolean().default(false),
});
export type CreateVendorContactInput = z.infer<typeof createVendorContactSchema>;

// ─── Catalog ──────────────────────────────────────────────────────────────

export const createMaterialCategorySchema = z.object({
  name: z.string().min(1),
  parentId: z.string().uuid().optional(),
  iconKey: z.string().optional(),
});
export type CreateMaterialCategoryInput = z.infer<typeof createMaterialCategorySchema>;

export const createMaterialSchema = z.object({
  name: z.string().min(1),
  sku: z.string().optional(),
  description: z.string().optional(),
  specification: z.string().optional(),
  brand: z.string().optional(),
  categoryId: z.string().uuid().optional(),
  vendorId: z.string().uuid().optional(),
  unit: z.enum(MATERIAL_UNITS).default("PCS"),
  unitPrice: z.coerce.number().nonnegative().default(0),
  currency: z.string().length(3).default("LKR"),
  taxRatePct: z.coerce.number().min(0).max(100).default(0),
  stockQty: z.coerce.number().nonnegative().default(0),
  reorderLevel: z.coerce.number().nonnegative().optional(),
  leadTimeDays: z.coerce.number().int().nonnegative().optional(),
  imageFileId: z.string().uuid().optional(),
});
export type CreateMaterialInput = z.infer<typeof createMaterialSchema>;

export const updateMaterialSchema = createMaterialSchema.partial().extend({
  isActive: z.boolean().optional(),
});
export type UpdateMaterialInput = z.infer<typeof updateMaterialSchema>;

/** CSV import runs in two passes — `dryRun` returns the row-level error report without writing. */
export const importMaterialsSchema = z.object({
  csv: z.string().min(1),
  dryRun: z.boolean().default(true),
});
export type ImportMaterialsInput = z.infer<typeof importMaterialsSchema>;

export interface ImportRowError {
  row: number;
  column: string;
  message: string;
}
export interface ImportResult {
  totalRows: number;
  validRows: number;
  imported: number;
  errors: ImportRowError[];
  dryRun: boolean;
}

// ─── Special items ────────────────────────────────────────────────────────

export const createSpecialItemSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  specification: z.string().optional(),
  phaseId: z.string().uuid().optional(),
  unit: z.enum(MATERIAL_UNITS).default("LUMP_SUM"),
  quantity: z.coerce.number().positive(),
  estimatedCost: z.coerce.number().nonnegative().optional(),
  requiredByDate: z.coerce.date().optional(),
  justification: z.string().optional(),
  isCustomFabrication: z.boolean().default(false),
});
export type CreateSpecialItemInput = z.infer<typeof createSpecialItemSchema>;

export const updateSpecialItemSchema = createSpecialItemSchema.partial();
export type UpdateSpecialItemInput = z.infer<typeof updateSpecialItemSchema>;

export const promoteSpecialItemSchema = z.object({
  categoryId: z.string().uuid().optional(),
  vendorId: z.string().uuid().optional(),
  unitPrice: z.coerce.number().nonnegative().default(0),
  sku: z.string().optional(),
});
export type PromoteSpecialItemInput = z.infer<typeof promoteSpecialItemSchema>;

// ─── Material requests ────────────────────────────────────────────────────

/** Exactly one of materialId / specialItemId identifies the line — enforced by the refinement below. */
export const materialRequestItemSchema = z
  .object({
    materialId: z.string().uuid().optional(),
    specialItemId: z.string().uuid().optional(),
    descriptionOverride: z.string().optional(),
    quantity: z.coerce.number().positive(),
    unit: z.enum(MATERIAL_UNITS),
    estimatedUnitPrice: z.coerce.number().nonnegative().default(0),
    notes: z.string().optional(),
  })
  .refine((v) => Boolean(v.materialId) !== Boolean(v.specialItemId), {
    message: "A line must reference either a catalog material or a special item, not both",
  });
export type MaterialRequestItemInput = z.infer<typeof materialRequestItemSchema>;

export const createMaterialRequestSchema = z.object({
  title: z.string().min(1),
  phaseId: z.string().uuid().optional(),
  taskId: z.string().uuid().optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  requiredByDate: z.coerce.date().optional(),
  deliveryLocation: z.string().optional(),
  justification: z.string().optional(),
  currency: z.string().length(3).default("LKR"),
  items: z.array(materialRequestItemSchema).min(1),
});
export type CreateMaterialRequestInput = z.infer<typeof createMaterialRequestSchema>;

export const updateMaterialRequestSchema = createMaterialRequestSchema.partial();
export type UpdateMaterialRequestInput = z.infer<typeof updateMaterialRequestSchema>;

export const approveRequestSchema = z.object({ comment: z.string().optional() });
export type ApproveRequestInput = z.infer<typeof approveRequestSchema>;

export const rejectRequestSchema = z.object({ reason: z.string().min(1) });
export type RejectRequestInput = z.infer<typeof rejectRequestSchema>;

/** One step of the org-configurable chain stored in SystemSetting['approval.material_request']. */
export const approvalStepSchema = z.object({
  step: z.number().int().min(1),
  roleKey: z.string().min(1),
  scope: z.enum(["project", "global"]).default("global"),
  thresholdAmount: z.coerce.number().nonnegative().default(0),
});
export type ApprovalStepConfig = z.infer<typeof approvalStepSchema>;

export const approvalChainSchema = z.object({ steps: z.array(approvalStepSchema).min(1) });
export type ApprovalChainInput = z.infer<typeof approvalChainSchema>;

// ─── RFQ ──────────────────────────────────────────────────────────────────

export const createRfqSchema = z.object({
  title: z.string().min(1),
  projectId: z.string().uuid().optional(),
  requestId: z.string().uuid().optional(),
  scope: z.string().optional(),
  terms: z.string().optional(),
  dueAt: z.coerce.date().optional(),
  vendorIds: z.array(z.string().uuid()).default([]),
});
export type CreateRfqInput = z.infer<typeof createRfqSchema>;

export const inviteRfqVendorsSchema = z.object({ vendorIds: z.array(z.string().uuid()).min(1) });
export type InviteRfqVendorsInput = z.infer<typeof inviteRfqVendorsSchema>;

export const awardRfqSchema = z.object({ quotationId: z.string().uuid() });
export type AwardRfqInput = z.infer<typeof awardRfqSchema>;

// ─── Quotations ───────────────────────────────────────────────────────────

export const quotationItemSchema = z.object({
  materialId: z.string().uuid().optional(),
  specialItemId: z.string().uuid().optional(),
  description: z.string().min(1),
  quantity: z.coerce.number().positive(),
  unit: z.enum(MATERIAL_UNITS),
  unitPrice: z.coerce.number().nonnegative(),
  taxRatePct: z.coerce.number().min(0).max(100).default(0),
  leadTimeDays: z.coerce.number().int().nonnegative().optional(),
  remarks: z.string().optional(),
});
export type QuotationItemInput = z.infer<typeof quotationItemSchema>;

export const createQuotationSchema = z.object({
  vendorId: z.string().uuid(),
  rfqId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  title: z.string().min(1),
  quotedAt: z.coerce.date().optional(),
  validUntil: z.coerce.date().optional(),
  deliveryDays: z.coerce.number().int().nonnegative().optional(),
  discountAmount: z.coerce.number().nonnegative().default(0),
  currency: z.string().length(3).default("LKR"),
  paymentTerms: z.string().optional(),
  warrantyTerms: z.string().optional(),
  notes: z.string().optional(),
  items: z.array(quotationItemSchema).min(1),
});
export type CreateQuotationInput = z.infer<typeof createQuotationSchema>;

export const updateQuotationSchema = createQuotationSchema.partial().omit({ vendorId: true });
export type UpdateQuotationInput = z.infer<typeof updateQuotationSchema>;

export const scoreQuotationSchema = z.object({
  scoreTechnical: z.coerce.number().min(0).max(100).optional(),
  scoreCommercial: z.coerce.number().min(0).max(100).optional(),
});
export type ScoreQuotationInput = z.infer<typeof scoreQuotationSchema>;

export const rejectQuotationSchema = z.object({ reason: z.string().min(1) });
export type RejectQuotationInput = z.infer<typeof rejectQuotationSchema>;

/** Shape returned by GET /rfqs/:id/comparison — one row per normalised line, one cell per vendor. */
export interface ComparisonCell {
  quotationId: string;
  vendorId: string;
  vendorName: string;
  unitPrice: string;
  lineTotal: string;
  leadTimeDays: number | null;
  isLowest: boolean;
}
export interface ComparisonRow {
  key: string;
  description: string;
  unit: string;
  quantity: string;
  cells: ComparisonCell[];
}
export interface ComparisonResult {
  rfqId: string;
  currency: string;
  rows: ComparisonRow[];
  totals: Array<{ quotationId: string; vendorId: string; vendorName: string; status: string; totalAmount: string; isLowestOverall: boolean; validUntil: string | null }>;
}

// ─── Purchase orders ──────────────────────────────────────────────────────

export const purchaseOrderItemSchema = z.object({
  materialId: z.string().uuid().optional(),
  description: z.string().min(1),
  quantity: z.coerce.number().positive(),
  unit: z.enum(MATERIAL_UNITS),
  unitPrice: z.coerce.number().nonnegative(),
  taxRatePct: z.coerce.number().min(0).max(100).default(0),
});
export type PurchaseOrderItemInput = z.infer<typeof purchaseOrderItemSchema>;

export const createPurchaseOrderSchema = z.object({
  projectId: z.string().uuid(),
  vendorId: z.string().uuid(),
  quotationId: z.string().uuid().optional(),
  expectedDeliveryDate: z.coerce.date().optional(),
  deliveryAddress: z.string().optional(),
  paymentTerms: z.string().optional(),
  currency: z.string().length(3).default("LKR"),
  notes: z.string().optional(),
  items: z.array(purchaseOrderItemSchema).min(1),
});
export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;

export const updatePurchaseOrderSchema = createPurchaseOrderSchema.partial().omit({ projectId: true, vendorId: true });
export type UpdatePurchaseOrderInput = z.infer<typeof updatePurchaseOrderSchema>;

export const cancelPurchaseOrderSchema = z.object({ reason: z.string().min(1) });
export type CancelPurchaseOrderInput = z.infer<typeof cancelPurchaseOrderSchema>;

// ─── Goods receipt ────────────────────────────────────────────────────────

export const goodsReceiptItemSchema = z
  .object({
    poItemId: z.string().uuid(),
    receivedQty: z.coerce.number().nonnegative(),
    acceptedQty: z.coerce.number().nonnegative(),
    rejectedQty: z.coerce.number().nonnegative().default(0),
    rejectionReason: z.string().optional(),
  })
  .refine((v) => Math.abs(v.acceptedQty + v.rejectedQty - v.receivedQty) < 1e-6, {
    message: "accepted + rejected must equal the received quantity",
  });
export type GoodsReceiptItemInput = z.infer<typeof goodsReceiptItemSchema>;

export const createGoodsReceiptSchema = z.object({
  receivedAt: z.coerce.date(),
  deliveryNoteNo: z.string().optional(),
  vehicleNo: z.string().optional(),
  remarks: z.string().optional(),
  storeLocation: z.string().optional(),
  items: z.array(goodsReceiptItemSchema).min(1),
});
export type CreateGoodsReceiptInput = z.infer<typeof createGoodsReceiptSchema>;

// ─── Inventory ────────────────────────────────────────────────────────────

export const createInventoryMovementSchema = z.object({
  materialId: z.string().uuid(),
  type: z.enum(MOVEMENT_TYPES),
  quantity: z.coerce.number().positive(),
  storeLocation: z.string().optional(),
  notes: z.string().optional(),
});
export type CreateInventoryMovementInput = z.infer<typeof createInventoryMovementSchema>;
