import { z } from "zod";

// ─── Documents ────────────────────────────────────────────────────────────

export const createDocumentSchema = z.object({
  name: z.string().min(1),
  fileId: z.string().uuid(),
  projectId: z.string().uuid().optional(),
  vendorId: z.string().uuid().optional(),
  folder: z.string().default("/"),
  category: z.string().optional(),
  description: z.string().optional(),
  expiresAt: z.coerce.date().optional(),
  isConfidential: z.boolean().default(false),
});
export type CreateDocumentInput = z.infer<typeof createDocumentSchema>;

export const updateDocumentSchema = z.object({
  name: z.string().min(1).optional(),
  folder: z.string().optional(),
  category: z.string().optional(),
  description: z.string().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
  isConfidential: z.boolean().optional(),
});
export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;

export const addDocumentVersionSchema = z.object({
  fileId: z.string().uuid(),
  changeNote: z.string().optional(),
});
export type AddDocumentVersionInput = z.infer<typeof addDocumentVersionSchema>;

// ─── Search ───────────────────────────────────────────────────────────────

export const SEARCH_TYPES = ["project", "task", "material", "vendor", "material_request"] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export const searchQuerySchema = z.object({
  q: z.string().min(1),
  types: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type SearchQueryInput = z.infer<typeof searchQuerySchema>;

export interface SearchHit {
  type: SearchType;
  id: string;
  title: string;
  subtitle: string | null;
  url: string;
}
export interface SearchResponse {
  q: string;
  hits: SearchHit[];
  counts: Record<string, number>;
}

// ─── Reports & exports ────────────────────────────────────────────────────

export const REPORT_KEYS = ["project-cost", "procurement-spend", "labour-utilisation", "vendor-performance"] as const;
export type ReportKey = (typeof REPORT_KEYS)[number];

export const EXPORT_FORMATS = ["csv", "json"] as const;

export const reportQuerySchema = z.object({
  projectId: z.string().uuid().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
export type ReportQueryInput = z.infer<typeof reportQuerySchema>;

export interface ReportTable {
  key: ReportKey;
  title: string;
  columns: Array<{ key: string; label: string; align?: "left" | "right" }>;
  rows: Array<Record<string, string | number | null>>;
  totals?: Record<string, string | number | null>;
}

// ─── Dashboard ────────────────────────────────────────────────────────────

export interface DashboardTile {
  key: string;
  label: string;
  value: string;
  hint?: string;
  href?: string;
  tone?: "default" | "positive" | "warning" | "danger";
}
export interface DashboardChartSeries {
  key: string;
  label: string;
  points: Array<{ label: string; value: number }>;
}
export interface DashboardSummary {
  roleKey: string;
  tiles: DashboardTile[];
  charts: DashboardChartSeries[];
  activity: Array<{ id: string; summary: string; actor: string | null; entityType: string; createdAt: string }>;
}
