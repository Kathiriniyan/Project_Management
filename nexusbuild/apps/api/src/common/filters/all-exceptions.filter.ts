import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from "@nestjs/common";
import type { ApiErrorShape } from "@nexusbuild/contracts";

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger("ExceptionFilter");

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = "INTERNAL_ERROR";
    let message = "An unexpected error occurred";
    let details: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === "string") {
        message = body;
      } else if (typeof body === "object" && body !== null) {
        const b = body as Record<string, unknown>;
        code = (b.code as string) ?? this.codeForStatus(status);
        message = (b.message as string) ?? exception.message;
        details = b.details ?? (Array.isArray(b.message) ? b.message : undefined);
      }
    } else if (exception instanceof Error) {
      this.logger.error(exception.message, exception.stack);
      message = exception.message;
    }

    if (status >= 500) {
      this.logger.error(`${request?.method} ${request?.url} → ${status}`, (exception as Error)?.stack);
    }

    const payload: ApiErrorShape = {
      success: false,
      error: { code, message, details },
      requestId: request?.requestId ?? "unknown",
      timestamp: new Date().toISOString(),
    };

    response.status(status).send(payload);
  }

  private codeForStatus(status: number): string {
    switch (status) {
      case 400:
        return "VALIDATION_ERROR";
      case 401:
        return "UNAUTHENTICATED";
      case 403:
        return "INSUFFICIENT_PERMISSIONS";
      case 404:
        return "NOT_FOUND";
      case 409:
        return "CONFLICT";
      default:
        return "INTERNAL_ERROR";
    }
  }
}
