import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";
import { RAW_RESPONSE_KEY } from "../decorators/raw.decorator";
import type { ApiSuccessShape } from "@nexusbuild/contracts";

interface Paginated<T> {
  data: T[];
  meta: Record<string, unknown>;
}

function isPaginated(value: unknown): value is Paginated<unknown> {
  return typeof value === "object" && value !== null && "data" in value && "meta" in value;
}

@Injectable()
export class TransformInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<ApiSuccessShape<unknown> | unknown> {
    // Document routes (PO print view, CSV export) return their payload as-is.
    const isRaw = this.reflector.getAllAndOverride<boolean>(RAW_RESPONSE_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (isRaw) return next.handle();

    return next.handle().pipe(
      map((result) => {
        const timestamp = new Date().toISOString();
        if (isPaginated(result)) {
          return { success: true, data: result.data, meta: result.meta, timestamp } as ApiSuccessShape<unknown>;
        }
        return { success: true, data: result, timestamp } as ApiSuccessShape<unknown>;
      }),
    );
  }
}
