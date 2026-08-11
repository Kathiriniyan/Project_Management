import { Body, Controller, Delete, Get, Param, Post } from "@nestjs/common";
import { presignRequestSchema, type PresignRequestInput } from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { FilesService } from "./files.service";

@Controller("files")
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post("presign")
  @Permissions("file:upload")
  presign(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(presignRequestSchema)) body: PresignRequestInput) {
    return this.files.presign(user.orgId, user.sub, body);
  }

  @Post(":id/complete")
  @Permissions("file:upload")
  complete(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.files.complete(user.orgId, id);
  }

  @Delete(":id")
  @Permissions("file:delete")
  delete(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.files.delete(user.orgId, user.sub, user.isGlobalRole, id);
  }

  @Get(":id/url")
  @Permissions("file:upload")
  getUrl(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.files.getUrl(user.orgId, id);
  }
}
