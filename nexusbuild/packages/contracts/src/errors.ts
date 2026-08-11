/**
 * Error codes are a closed union so the frontend can switch on `error.code`
 * and show a specific message instead of a generic toast.
 */
export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "UNAUTHENTICATED",
  "TOKEN_EXPIRED",
  "TOKEN_INVALID",
  "TOKEN_REUSE_DETECTED",
  "INSUFFICIENT_PERMISSIONS",
  "NOT_A_PROJECT_MEMBER",
  "ACCOUNT_LOCKED",
  "INVALID_CREDENTIALS",
  "MFA_REQUIRED",
  "MFA_INVALID_CODE",
  "PASSWORD_CHANGE_REQUIRED",
  "INVITATION_INVALID_OR_EXPIRED",
  "RESET_TOKEN_INVALID_OR_EXPIRED",
  "VERIFICATION_TOKEN_INVALID_OR_EXPIRED",
  "NOT_FOUND",
  "CONFLICT",
  "LAST_SUPER_ADMIN",
  "INVALID_TRANSITION",
  "INTERNAL_ERROR",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ApiErrorShape {
  success: false;
  error: {
    code: ErrorCode | string;
    message: string;
    details?: unknown;
  };
  requestId: string;
  timestamp: string;
}

export interface ApiSuccessShape<T> {
  success: true;
  data: T;
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    totalPages?: number;
    [key: string]: unknown;
  };
  timestamp: string;
}
