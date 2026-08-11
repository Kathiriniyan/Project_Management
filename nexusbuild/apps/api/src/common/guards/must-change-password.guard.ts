import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import type { AuthContext } from "../types/auth-context";

const ALWAYS_ALLOWED_PATHS = ["/auth/change-password", "/auth/logout", "/auth/logout-all", "/auth/me"];

/**
 * If BOOTSTRAP_FORCE_PASSWORD_CHANGE (or an admin-forced reset) left
 * `mustChangePassword` set, every route except a small allow-list is
 * blocked until the user changes it.
 */
@Injectable()
export class MustChangePasswordGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;

    const request = ctx.switchToHttp().getRequest();
    const user: AuthContext | undefined = request.user;
    if (!user?.mustChangePassword) return true;

    if (ALWAYS_ALLOWED_PATHS.some((p) => request.url?.startsWith(p))) return true;

    throw new ForbiddenException({ code: "PASSWORD_CHANGE_REQUIRED", message: "You must change your password before continuing" });
  }
}
