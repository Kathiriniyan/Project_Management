import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import {
  addDocumentVersionSchema,
  createDocumentSchema,
  updateDocumentSchema,
  type AddDocumentVersionInput,
  type CreateDocumentInput,
  type UpdateDocumentInput,
} from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { DocumentsService } from "./documents.service";

@Controller("documents")
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  @Permissions("document:read")
  list(
    @CurrentUser() user: AuthContext,
    @Query("page") page = "1",
    @Query("limit") limit = "20",
    @Query("projectId") projectId?: string,
    @Query("vendorId") vendorId?: string,
    @Query("folder") folder?: string,
    @Query("category") category?: string,
    @Query("q") q?: string,
  ) {
    return this.documents.list(user, { page: Number(page), limit: Number(limit), projectId, vendorId, folder, category, q });
  }

  @Get("folders")
  @Permissions("document:read")
  folders(@CurrentUser() user: AuthContext, @Query("projectId") projectId?: string) {
    return this.documents.folders(user, projectId);
  }

  @Post()
  @Permissions("document:manage")
  create(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(createDocumentSchema)) body: CreateDocumentInput) {
    return this.documents.create(user, body);
  }

  @Get(":id")
  @Permissions("document:read")
  get(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.documents.get(user, id);
  }

  @Patch(":id")
  @Permissions("document:manage")
  update(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateDocumentSchema)) body: UpdateDocumentInput) {
    return this.documents.update(user, id, body);
  }

  @Post(":id/versions")
  @Permissions("document:manage")
  addVersion(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(addDocumentVersionSchema)) body: AddDocumentVersionInput) {
    return this.documents.addVersion(user, id, body);
  }

  @Delete(":id")
  @Permissions("document:manage")
  @HttpCode(204)
  async delete(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    await this.documents.delete(user, id);
  }
}
