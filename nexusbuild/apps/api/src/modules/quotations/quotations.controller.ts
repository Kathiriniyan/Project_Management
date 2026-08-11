import { Body, Controller, Get, Param, Patch, Post, Query } from "@nestjs/common";
import {
  createQuotationSchema,
  rejectQuotationSchema,
  scoreQuotationSchema,
  updateQuotationSchema,
  type CreateQuotationInput,
  type RejectQuotationInput,
  type ScoreQuotationInput,
  type UpdateQuotationInput,
} from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { QuotationsService } from "./quotations.service";

@Controller("quotations")
export class QuotationsController {
  constructor(private readonly quotations: QuotationsService) {}

  @Get()
  @Permissions("quotation:read")
  list(
    @CurrentUser() user: AuthContext,
    @Query("page") page = "1",
    @Query("limit") limit = "20",
    @Query("rfqId") rfqId?: string,
    @Query("vendorId") vendorId?: string,
    @Query("projectId") projectId?: string,
    @Query("status") status?: string,
  ) {
    return this.quotations.list(user, { page: Number(page), limit: Number(limit), rfqId, vendorId, projectId, status });
  }

  @Post()
  @Permissions("quotation:create")
  create(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(createQuotationSchema)) body: CreateQuotationInput) {
    return this.quotations.create(user, body);
  }

  @Get(":id")
  @Permissions("quotation:read")
  get(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.quotations.get(user, id);
  }

  @Patch(":id")
  @Permissions("quotation:create")
  update(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateQuotationSchema)) body: UpdateQuotationInput) {
    return this.quotations.update(user, id, body);
  }

  @Post(":id/score")
  @Permissions("quotation:read")
  score(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(scoreQuotationSchema)) body: ScoreQuotationInput) {
    return this.quotations.score(user, id, body);
  }

  @Post(":id/shortlist")
  @Permissions("quotation:read")
  shortlist(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.quotations.shortlist(user, id);
  }

  @Post(":id/award")
  @Permissions("quotation:award")
  award(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.quotations.award(user, id);
  }

  @Post(":id/reject")
  @Permissions("quotation:award")
  reject(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(rejectQuotationSchema)) body: RejectQuotationInput) {
    return this.quotations.reject(user, id, body);
  }
}
