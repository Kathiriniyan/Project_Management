import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import { RedisService } from "../../infra/redis/redis.service";
import { buildAuthContext } from "../types/auth-context";

export interface AccessTokenClaims {
  sub: string;
  orgId: string;
  roleId: string;
  roleKey: string;
  isGlobalRole: boolean;
  perms: string[];
  sid: string;
  jti: string;
  rv: number; // role permission version, invalidated when a role's perms change
  mustChangePassword: boolean;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()]);
    const request = ctx.switchToHttp().getRequest();

    const token = this.extractToken(request);
    if (!token) {
      if (isPublic) return true;
      throw new UnauthorizedException({ code: "UNAUTHENTICATED", message: "Missing access token" });
    }

    let claims: AccessTokenClaims;
    try {
      claims = await this.jwt.verifyAsync<AccessTokenClaims>(token, {
        publicKey: Buffer.from(this.config.get<string>("JWT_PUBLIC_KEY_BASE64")!, "base64").toString("utf8"),
        algorithms: ["RS256"],
        issuer: this.config.get<string>("JWT_ISSUER"),
        audience: this.config.get<string>("JWT_AUDIENCE"),
      });
    } catch (err) {
      if (isPublic) return true;
      const expired = (err as { name?: string })?.name === "TokenExpiredError";
      throw new UnauthorizedException({
        code: expired ? "TOKEN_EXPIRED" : "TOKEN_INVALID",
        message: expired ? "Access token expired" : "Invalid access token",
      });
    }

    // Permission-version check: if a role's permissions changed since this
    // token was issued, force the client to refresh rather than trust a
    // stale `perms[]` claim.
    const currentVersion = await this.redis.get<number>(`role:${claims.roleId}:v`);
    const perms = claims.perms;
    if (currentVersion !== null && currentVersion !== claims.rv) {
      if (isPublic) return true;
      throw new UnauthorizedException({ code: "TOKEN_EXPIRED", message: "Permissions changed — please refresh" });
    }

    request.user = buildAuthContext({
      sub: claims.sub,
      orgId: claims.orgId,
      roleId: claims.roleId,
      roleKey: claims.roleKey,
      isGlobalRole: claims.isGlobalRole,
      permissions: perms,
      sid: claims.sid,
      jti: claims.jti,
      mustChangePassword: claims.mustChangePassword,
    });

    return true;
  }

  private extractToken(request: { headers: Record<string, string | undefined>; cookies?: Record<string, string> }): string | null {
    const auth = request.headers["authorization"];
    if (auth?.startsWith("Bearer ")) return auth.slice(7);
    return request.cookies?.["nb_at"] ?? null;
  }
}
