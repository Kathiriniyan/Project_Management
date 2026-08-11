import { z } from "zod";

export const INSPECTION_RESULTS = ["PASS", "FAIL", "CONDITIONAL_PASS", "NOT_APPLICABLE"] as const;
export const SNAG_SEVERITIES = ["MINOR", "MAJOR", "CRITICAL"] as const;
export const SNAG_STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "VERIFIED", "REOPENED", "CLOSED"] as const;
export const INCIDENT_SEVERITIES = ["NEAR_MISS", "MINOR", "MAJOR", "FATAL"] as const;
export const EQUIPMENT_STATUSES = ["AVAILABLE", "ALLOCATED", "MAINTENANCE", "RETIRED"] as const;

// ─── Inspections ──────────────────────────────────────────────────────────

export const inspectionItemSchema = z.object({
  sequence: z.coerce.number().int().min(1),
  label: z.string().min(1),
});
export type InspectionItemInput = z.infer<typeof inspectionItemSchema>;

export const createInspectionSchema = z.object({
  title: z.string().min(1),
  type: z.string().min(1),
  phaseId: z.string().uuid().optional(),
  taskId: z.string().uuid().optional(),
  scheduledAt: z.coerce.date().optional(),
  inspectorId: z.string().uuid().optional(),
  remarks: z.string().optional(),
  items: z.array(inspectionItemSchema).default([]),
});
export type CreateInspectionInput = z.infer<typeof createInspectionSchema>;

export const recordInspectionItemSchema = z.object({
  id: z.string().uuid(),
  isChecked: z.boolean().default(false),
  result: z.enum(INSPECTION_RESULTS).optional(),
  remarks: z.string().optional(),
});

/** Conducting an inspection records every checklist line and rolls them up into the overall result. */
export const conductInspectionSchema = z.object({
  inspectedAt: z.coerce.date().optional(),
  remarks: z.string().optional(),
  items: z.array(recordInspectionItemSchema).default([]),
  /** Any FAIL line auto-raises a snag unless this is false. */
  raiseSnagsForFailures: z.boolean().default(true),
});
export type ConductInspectionInput = z.infer<typeof conductInspectionSchema>;

// ─── Snags ────────────────────────────────────────────────────────────────

export const createSnagSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  location: z.string().optional(),
  severity: z.enum(SNAG_SEVERITIES).default("MINOR"),
  inspectionId: z.string().uuid().optional(),
  assignedToId: z.string().uuid().optional(),
  dueDate: z.coerce.date().optional(),
});
export type CreateSnagInput = z.infer<typeof createSnagSchema>;

export const updateSnagSchema = createSnagSchema.partial();
export type UpdateSnagInput = z.infer<typeof updateSnagSchema>;

export const assignSnagSchema = z.object({
  assignedToId: z.string().uuid(),
  dueDate: z.coerce.date().optional(),
});
export type AssignSnagInput = z.infer<typeof assignSnagSchema>;

export const changeSnagStatusSchema = z.object({
  status: z.enum(SNAG_STATUSES),
  note: z.string().optional(),
});
export type ChangeSnagStatusInput = z.infer<typeof changeSnagStatusSchema>;

// ─── Safety incidents ─────────────────────────────────────────────────────

export const createIncidentSchema = z.object({
  occurredAt: z.coerce.date(),
  location: z.string().optional(),
  severity: z.enum(INCIDENT_SEVERITIES),
  description: z.string().min(1),
  personsInvolved: z.array(z.object({ name: z.string(), role: z.string().optional(), injury: z.string().optional() })).default([]),
  immediateAction: z.string().optional(),
});
export type CreateIncidentInput = z.infer<typeof createIncidentSchema>;

export const updateIncidentSchema = z.object({
  rootCause: z.string().optional(),
  correctiveAction: z.string().optional(),
  immediateAction: z.string().optional(),
  severity: z.enum(INCIDENT_SEVERITIES).optional(),
  close: z.boolean().optional(),
});
export type UpdateIncidentInput = z.infer<typeof updateIncidentSchema>;

// ─── Equipment ────────────────────────────────────────────────────────────

export const createEquipmentSchema = z.object({
  name: z.string().min(1),
  type: z.string().min(1),
  serialNo: z.string().optional(),
  purchaseDate: z.coerce.date().optional(),
  purchaseCost: z.coerce.number().nonnegative().optional(),
  hourlyRate: z.coerce.number().nonnegative().optional(),
  nextServiceDate: z.coerce.date().optional(),
  imageFileId: z.string().uuid().optional(),
});
export type CreateEquipmentInput = z.infer<typeof createEquipmentSchema>;

export const updateEquipmentSchema = createEquipmentSchema.partial().extend({
  status: z.enum(EQUIPMENT_STATUSES).optional(),
});
export type UpdateEquipmentInput = z.infer<typeof updateEquipmentSchema>;

export const allocateEquipmentSchema = z.object({
  projectId: z.string().uuid(),
  allocatedFrom: z.coerce.date(),
  allocatedTo: z.coerce.date().optional(),
  notes: z.string().optional(),
});
export type AllocateEquipmentInput = z.infer<typeof allocateEquipmentSchema>;

export const returnEquipmentSchema = z.object({
  returnedAt: z.coerce.date(),
  hoursUsed: z.coerce.number().nonnegative().optional(),
  notes: z.string().optional(),
});
export type ReturnEquipmentInput = z.infer<typeof returnEquipmentSchema>;
