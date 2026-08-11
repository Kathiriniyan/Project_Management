import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ApiErrorShape } from "@nexusbuild/contracts";

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(exception: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = "INTERNAL_ERROR";
    let message = "Database error";

    switch (exception.code) {
      case "P2002":
        status = HttpStatus.CONFLICT;
        code = "CONFLICT";
        message = `Duplicate value for ${(exception.meta?.target as string[])?.join(", ") ?? "a unique field"}`;
        break;
      case "P2025":
        status = HttpStatus.NOT_FOUND;
        code = "NOT_FOUND";
        message = "Record not found";
        break;
      case "P2003":
        status = HttpStatus.CONFLICT;
        code = "CONFLICT";
        message = "Related record not found or in use";
        break;
      default:
        break;
    }

    const payload: ApiErrorShape = {
      success: false,
      error: { code, message, details: { prismaCode: exception.code } },
      requestId: request?.requestId ?? "unknown",
      timestamp: new Date().toISOString(),
    };

    response.status(status).send(payload);
  }
}
