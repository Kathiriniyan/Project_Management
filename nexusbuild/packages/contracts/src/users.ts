import { z } from "zod";

export const createUserSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email(),
  roleId: z.string().uuid(),
  departmentId: z.string().uuid().optional(),
  phone: z.string().optional(),
  designation: z.string().optional(),
  employeeCode: z.string().optional(),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  phone: z.string().optional(),
  designation: z.string().optional(),
  departmentId: z.string().uuid().nullable().optional(),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const updateUserStatusSchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]),
});
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;

export const updateUserRoleSchema = z.object({ roleId: z.string().uuid() });
export type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>;

export const createRoleSchema = z.object({
  key: z.string().min(2).regex(/^[A-Z_]+$/, "Uppercase letters and underscores only"),
  name: z.string().min(1),
  description: z.string().optional(),
  level: z.number().int().min(1).max(89).default(30),
  colorHex: z.string().optional(),
});
export type CreateRoleInput = z.infer<typeof createRoleSchema>;

export const updateRolePermissionsSchema = z.object({
  permissionKeys: z.array(z.string()),
});
export type UpdateRolePermissionsInput = z.infer<typeof updateRolePermissionsSchema>;

export const createDepartmentSchema = z.object({
  name: z.string().min(1),
  code: z.string().optional(),
  headId: z.string().uuid().optional(),
});
export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;

export const updateOrganisationSchema = z.object({
  name: z.string().min(1).optional(),
  legalName: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  addressLine1: z.string().optional(),
  city: z.string().optional(),
  country: z.string().optional(),
  timezone: z.string().optional(),
  currency: z.string().length(3).optional(),
});
export type UpdateOrganisationInput = z.infer<typeof updateOrganisationSchema>;
