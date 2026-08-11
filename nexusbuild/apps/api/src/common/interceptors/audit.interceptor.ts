import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Observable } from "rxjs";
import { tap } from "rxjs/operators";
import { AuditAction } from "@prisma/client";
import { AuditService } from "../../modules/audit/audit.service";
import type { AuthContext } from "../types/auth-context";

const METHOD_ACTION: Partial<Record<string, AuditAction>> = {
  POST: AuditAction.CREATE,
  PATCH: AuditAction.UPDATE,
  PUT: AuditAction.UPDATE,
  DELETE: AuditAction.DELETE,
};

/**
 * Blanket, best-effort audit trail for mutations that don't already write
 * their own specific row (login, password change, etc. — those are
 * logged explicitly by AuthService with a richer summary). Skips /auth/*
 * to avoid double-logging and skips read-only requests entirely.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = ctx.switchToHttp().getRequest();
    const method = request.method as string;
    const action = METHOD_ACTION[method];
    const user: AuthContext | undefined = request.user;

    if (!action || !user || (request.url as string)?.startsWith("/auth")) {
      return next.handle();
    }

    return next.handle().pipe(
      tap((result) => {
        const entityType = this.inferEntityType(request.route?.path ?? request.url);
        const entityId = this.inferEntityId(result, request.params);
        this.audit
          .log({
            orgId: user.orgId,
            userId: user.sub,
            action,
            entityType,
            entityId,
            summary: `${method} ${request.url}`,
            ipAddress: request.ip,
            userAgent: request.headers?.["user-agent"],
          })
          .catch(() => undefined); // audit failures must never break the request
      }),
    );
  }

  private inferEntityType(path: string): string {
    const segment = path?.split("/").filter(Boolean)[0] ?? "unknown";
    return segment.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  }

  private inferEntityId(result: unknown, params: Record<string, string>): string | null {
    if (result && typeof result === "object" && "id" in result) {
      return String((result as { id: unknown }).id);
    }
    return params?.id ?? null;
  }
}
