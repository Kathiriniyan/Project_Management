import { z } from "zod";

export const ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "HALF_DAY", "LEAVE", "HOLIDAY"] as const;

export const markAttendanceSchema = z.object({
  userId: z.string().uuid(),
  date: z.coerce.date(),
  status: z.enum(ATTENDANCE_STATUSES).default("PRESENT"),
  notes: z.string().optional(),
});
export type MarkAttendanceInput = z.infer<typeof markAttendanceSchema>;

export const selfCheckinSchema = z.object({
  projectId: z.string().uuid(),
  lat: z.number().optional(),
  lng: z.number().optional(),
});
export type SelfCheckinInput = z.infer<typeof selfCheckinSchema>;

export const createTimeLogSchema = z.object({
  taskId: z.string().uuid().optional(),
  date: z.coerce.date(),
  hours: z.coerce.number().positive().max(24),
  notes: z.string().optional(),
});
export type CreateTimeLogInput = z.infer<typeof createTimeLogSchema>;

export const createDailyReportSchema = z.object({
  date: z.coerce.date(),
  weather: z.string().optional(),
  temperatureC: z.number().optional(),
  manpowerCount: z.number().int().nonnegative().default(0),
  workDone: z.string().min(1),
  issues: z.string().optional(),
  nextDayPlan: z.string().optional(),
});
export type CreateDailyReportInput = z.infer<typeof createDailyReportSchema>;
