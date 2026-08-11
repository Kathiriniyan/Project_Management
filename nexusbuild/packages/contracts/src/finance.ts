import { z } from "zod";
import { MATERIAL_UNITS } from "./procurement";

export const INVOICE_STATUSES = ["DRAFT", "SENT", "PARTIALLY_PAID", "PAID", "OVERDUE", "VOID"] as const;
export const PAYMENT_METHODS = ["BANK_TRANSFER", "CHEQUE", "CASH", "CARD", "ONLINE"] as const;
export const VARIATION_STATUSES = ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED"] as const;
export const INVOICE_DIRECTIONS = ["PAYABLE", "RECEIVABLE"] as const;

// ─── Budgets & BOQ ────────────────────────────────────────────────────────

/** A budget line linked to a phase *is* the BOQ line for that phase. */
export const budgetLineSchema = z.object({
  phaseId: z.string().uuid().optional(),
  itemCode: z.string().optional(),
  description: z.string().min(1),
  category: z.string().optional(),
  quantity: z.coerce.number().nonnegative().default(1),
  unit: z.enum(MATERIAL_UNITS).default("LUMP_SUM"),
  rate: z.coerce.number().nonnegative().default(0),
});
export type BudgetLineInput = z.infer<typeof budgetLineSchema>;

export const createBudgetSchema = z.object({
  name: z.string().min(1),
  lines: z.array(budgetLineSchema).default([]),
});
export type CreateBudgetInput = z.infer<typeof createBudgetSchema>;

/** Editing an active budget mints a new version rather than mutating history. */
export const reviseBudgetSchema = z.object({
  name: z.string().min(1).optional(),
  lines: z.array(budgetLineSchema).min(1),
});
export type ReviseBudgetInput = z.infer<typeof reviseBudgetSchema>;

// ─── Cost entries ─────────────────────────────────────────────────────────

export const createCostEntrySchema = z.object({
  phaseId: z.string().uuid().optional(),
  budgetLineId: z.string().uuid().optional(),
  category: z.string().min(1),
  description: z.string().min(1),
  amount: z.coerce.number(),
  currency: z.string().length(3).default("LKR"),
  incurredOn: z.coerce.date(),
});
export type CreateCostEntryInput = z.infer<typeof createCostEntrySchema>;

// ─── Variation orders ─────────────────────────────────────────────────────

export const createVariationSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  reason: z.string().optional(),
  costImpact: z.coerce.number().default(0),
  timeImpactDays: z.coerce.number().int().default(0),
});
export type CreateVariationInput = z.infer<typeof createVariationSchema>;

export const updateVariationSchema = createVariationSchema.partial();
export type UpdateVariationInput = z.infer<typeof updateVariationSchema>;

export const decideVariationSchema = z.object({
  approve: z.boolean(),
  comment: z.string().optional(),
});
export type DecideVariationInput = z.infer<typeof decideVariationSchema>;

// ─── Invoices & payments ──────────────────────────────────────────────────

export const invoiceItemSchema = z.object({
  description: z.string().min(1),
  quantity: z.coerce.number().positive().default(1),
  unitPrice: z.coerce.number().nonnegative(),
  taxRatePct: z.coerce.number().min(0).max(100).default(0),
});
export type InvoiceItemInput = z.infer<typeof invoiceItemSchema>;

export const createInvoiceSchema = z.object({
  projectId: z.string().uuid(),
  direction: z.enum(INVOICE_DIRECTIONS).default("PAYABLE"),
  vendorId: z.string().uuid().optional(),
  clientName: z.string().optional(),
  poId: z.string().uuid().optional(),
  issueDate: z.coerce.date(),
  dueDate: z.coerce.date(),
  currency: z.string().length(3).default("LKR"),
  notes: z.string().optional(),
  items: z.array(invoiceItemSchema).min(1),
});
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;

export const updateInvoiceSchema = createInvoiceSchema.partial().omit({ projectId: true });
export type UpdateInvoiceInput = z.infer<typeof updateInvoiceSchema>;

export const recordPaymentSchema = z.object({
  amount: z.coerce.number().positive(),
  currency: z.string().length(3).default("LKR"),
  method: z.enum(PAYMENT_METHODS).default("BANK_TRANSFER"),
  referenceNo: z.string().optional(),
  paidOn: z.coerce.date(),
  notes: z.string().optional(),
});
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

// ─── Reports ──────────────────────────────────────────────────────────────

export interface BudgetVsActualLine {
  phaseId: string | null;
  phaseName: string;
  budgeted: string;
  actual: string;
  variance: string;
  variancePct: number;
}
export interface BudgetVsActualReport {
  projectId: string;
  currency: string;
  budgetTotal: string;
  actualTotal: string;
  variance: string;
  lines: BudgetVsActualLine[];
  sCurve: Array<{ month: string; plannedCumulative: string; actualCumulative: string }>;
}
