import { BadRequestException, PipeTransform } from "@nestjs/common";
import type { ZodSchema } from "zod";

/**
 * Applied per-parameter — `@Body(new ZodValidationPipe(loginSchema)) body: LoginInput`
 * — rather than as a single global pipe, since a zod schema is meaningful
 * per-route and there is no generic way to recover which schema applies
 * to a given handler from inside a truly global PipeTransform.
 */
export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: ZodSchema) {}

  transform(value: unknown) {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Validation failed",
        details: result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      });
    }
    return result.data;
  }
}
