import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { PERMS_KEY } from "../decorators/permissions.decorator";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import type { AuthContext } from "../types/auth-context";

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()]);
    const required = this.reflector.getAllAndOverride<string[]>(PERMS_KEY, [ctx.getHandler(), ctx.getClass()]);

    if (isPublic) return true;
    if (!required?.length) return true;

    const { user }: { user: AuthContext } = ctx.switchToHttp().getRequest();
    const ok = required.every((p) => user.can(p));
    if (!ok) {
      throw new ForbiddenException({ code: "INSUFFICIENT_PERMISSIONS", message: "Insufficient permissions", required });
    }
    return true;
  }
}
