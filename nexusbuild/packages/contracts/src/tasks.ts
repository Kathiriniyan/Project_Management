import { z } from "zod";

export const TASK_STATUSES = ["BACKLOG", "PENDING", "IN_PROGRESS", "BLOCKED", "IN_REVIEW", "COMPLETED", "CANCELLED"] as const;
export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export const DEPENDENCY_TYPES = ["FINISH_TO_START", "START_TO_START", "FINISH_TO_FINISH", "START_TO_FINISH"] as const;

export const createTaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  phaseId: z.string().uuid().optional(),
  parentTaskId: z.string().uuid().optional(),
  priority: z.enum(TASK_PRIORITIES).default("MEDIUM"),
  startDate: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional(),
  estimatedHours: z.coerce.number().nonnegative().optional(),
  location: z.string().optional(),
  weight: z.coerce.number().positive().default(1),
  assigneeIds: z.array(z.string().uuid()).default([]),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = createTaskSchema.partial().omit({ assigneeIds: true });
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const changeTaskStatusSchema = z.object({
  status: z.enum(TASK_STATUSES),
  note: z.string().optional(),
});
export type ChangeTaskStatusInput = z.infer<typeof changeTaskStatusSchema>;

export const updateTaskProgressSchema = z.object({ progressPct: z.coerce.number().min(0).max(100) });
export type UpdateTaskProgressInput = z.infer<typeof updateTaskProgressSchema>;

export const assignTaskSchema = z.object({ userIds: z.array(z.string().uuid()).min(1) });
export type AssignTaskInput = z.infer<typeof assignTaskSchema>;

export const createDependencySchema = z.object({
  dependsOnId: z.string().uuid(),
  type: z.enum(DEPENDENCY_TYPES).default("FINISH_TO_START"),
  lagDays: z.number().int().default(0),
});
export type CreateDependencyInput = z.infer<typeof createDependencySchema>;

export const createCommentSchema = z.object({
  body: z.string().min(1),
  parentId: z.string().uuid().optional(),
  mentionedUserIds: z.array(z.string().uuid()).default([]),
});
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
