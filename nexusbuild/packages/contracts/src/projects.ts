import { z } from "zod";

export const PROJECT_STATUSES = ["DRAFT", "PLANNING", "IN_PROGRESS", "ON_HOLD", "COMPLETED", "CANCELLED", "CLOSED"] as const;
export const PROJECT_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export const PROJECT_ROLES = ["MANAGER", "ENGINEER", "SUPERVISOR", "LABOUR", "VIEWER", "CLIENT"] as const;

export const createProjectSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  priority: z.enum(PROJECT_PRIORITIES).default("MEDIUM"),
  projectType: z.string().optional(),
  location: z.string().optional(),
  city: z.string().optional(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date().optional(),
  budget: z.coerce.number().nonnegative().default(0),
  currency: z.string().length(3).default("LKR"),
  managerId: z.string().uuid().optional(),
  clientName: z.string().optional(),
  clientContact: z.string().optional(),
  clientEmail: z.string().email().optional(),
  tags: z.array(z.string()).default([]),
});
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const updateProjectSchema = createProjectSchema.partial();
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export const changeProjectStatusSchema = z.object({
  status: z.enum(PROJECT_STATUSES),
  reason: z.string().optional(),
});
export type ChangeProjectStatusInput = z.infer<typeof changeProjectStatusSchema>;

export const addProjectMemberSchema = z.object({
  userId: z.string().uuid(),
  projectRole: z.enum(PROJECT_ROLES).default("ENGINEER"),
  allocationPct: z.number().int().min(1).max(100).default(100),
});
export type AddProjectMemberInput = z.infer<typeof addProjectMemberSchema>;

export const createPhaseSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  estimatedCost: z.coerce.number().nonnegative().default(0),
  weight: z.coerce.number().min(0).max(100).default(0),
});
export type CreatePhaseInput = z.infer<typeof createPhaseSchema>;

export const updatePhaseSchema = createPhaseSchema.partial().extend({
  status: z.enum(["NOT_STARTED", "IN_PROGRESS", "ON_HOLD", "COMPLETED"]).optional(),
});
export type UpdatePhaseInput = z.infer<typeof updatePhaseSchema>;

export const reorderPhasesSchema = z.object({ orderedIds: z.array(z.string().uuid()) });
export type ReorderPhasesInput = z.infer<typeof reorderPhasesSchema>;

export const createMilestoneSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  phaseId: z.string().uuid().optional(),
  dueDate: z.coerce.date(),
  isBillable: z.boolean().default(false),
  billingAmount: z.coerce.number().nonnegative().optional(),
});
export type CreateMilestoneInput = z.infer<typeof createMilestoneSchema>;
