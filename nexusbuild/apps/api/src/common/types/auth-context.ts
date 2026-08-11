/** Shape of `req.user`, populated by JwtAuthGuard from the verified access token. */
export interface AuthContext {
  sub: string; // userId
  orgId: string;
  roleId: string;
  roleKey: string;
  isGlobalRole: boolean;
  permissions: string[];
  sid: string; // sessionId
  jti: string;
  mustChangePassword: boolean;

  /** Convenience helper mirrored on the client's `can()`. */
  can(permission: string): boolean;
}

export function buildAuthContext(payload: {
  sub: string;
  orgId: string;
  roleId: string;
  roleKey: string;
  isGlobalRole: boolean;
  permissions: string[];
  sid: string;
  jti: string;
  mustChangePassword: boolean;
}): AuthContext {
  return {
    ...payload,
    can(permission: string) {
      return payload.permissions.includes(permission) || payload.permissions.includes("*");
    },
  };
}
