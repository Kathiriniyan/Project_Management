import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  rememberMe: z.boolean().optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(10, "Password must be at least 10 characters"),
  })
  .refine((d) => d.currentPassword !== d.newPassword, {
    message: "New password must be different from the current password",
    path: ["newPassword"],
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const forgotPasswordSchema = z.object({ email: z.string().email() });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  newPassword: z.string().min(10, "Password must be at least 10 characters"),
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const verifyEmailSchema = z.object({ token: z.string().min(1) });
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

export const acceptInvitationSchema = z.object({
  token: z.string().min(1),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  password: z.string().min(10, "Password must be at least 10 characters"),
});
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;

export const mfaEnableSchema = z.object({ code: z.string().length(6) });
export type MfaEnableInput = z.infer<typeof mfaEnableSchema>;

export const mfaVerifySchema = z.object({
  mfaToken: z.string().min(1),
  code: z.string().min(6).max(10),
});
export type MfaVerifyInput = z.infer<typeof mfaVerifySchema>;

export const mfaDisableSchema = z.object({ password: z.string().min(1) });
export type MfaDisableInput = z.infer<typeof mfaDisableSchema>;

export const updateProfileSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  phone: z.string().optional(),
  locale: z.string().optional(),
  timezone: z.string().optional(),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const inviteUserSchema = z.object({
  email: z.string().email(),
  roleId: z.string().uuid(),
  departmentId: z.string().uuid().optional(),
  projectIds: z.array(z.string().uuid()).default([]),
});
export type InviteUserInput = z.infer<typeof inviteUserSchema>;

export interface AuthUserDto {
  id: string;
  orgId: string;
  firstName: string;
  lastName: string;
  email: string;
  avatarFileId: string | null;
  roleId: string;
  roleKey: string;
  roleName: string;
  isGlobalRole: boolean;
  permissions: string[];
  mustChangePassword: boolean;
  mfaEnabled: boolean;
  status: string;
}

export interface LoginResponseDto {
  user: AuthUserDto;
  accessToken: string;
  expiresIn: number;
  requiresPasswordChange?: boolean;
  requiresMfa?: boolean;
  mfaToken?: string;
}
