import { Body, Controller, Delete, Get, Param, Post, Query } from "@nestjs/common";
import {
  awardRfqSchema,
  createRfqSchema,
  inviteRfqVendorsSchema,
  type AwardRfqInput,
  type CreateRfqInput,
  type InviteRfqVendorsInput,
} from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { RfqService } from "./rfq.service";

@Controller()
export class RfqController {
  constructor(private readonly rfqs: RfqService) {}

  @Get("rfqs")
  @Permissions("rfq:read")
  list(
    @CurrentUser() user: AuthContext,
    @Query("page") page = "1",
    @Query("limit") limit = "20",
    @Query("projectId") projectId?: string,
    @Query("status") status?: string,
    @Query("q") q?: string,
  ) {
    return this.rfqs.list(user, { page: Number(page), limit: Number(limit), projectId, status, q });
  }

  @Post("rfqs")
  @Permissions("rfq:create")
  create(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(createRfqSchema)) body: CreateRfqInput) {
    return this.rfqs.create(user, body);
  }

  /** Shorthand used by the request detail screen: raise an RFQ straight off the request. */
  @Post("material-requests/:id/rfq")
  @Permissions("rfq:create")
  createFromRequest(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createRfqSchema)) body: CreateRfqInput) {
    return this.rfqs.create(user, { ...body, requestId: id });
  }

  @Get("rfqs/:id")
  @Permissions("rfq:read")
  get(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.rfqs.get(user, id);
  }

  @Get("rfqs/:id/comparison")
  @Permissions("quotation:read")
  comparison(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.rfqs.comparison(user, id);
  }

  @Post("rfqs/:id/vendors")
  @Permissions("rfq:create")
  invite(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(inviteRfqVendorsSchema)) body: InviteRfqVendorsInput) {
    return this.rfqs.inviteVendors(user, id, body);
  }

  @Delete("rfqs/:id/vendors/:vendorId")
  @Permissions("rfq:create")
  removeVendor(@CurrentUser() user: AuthContext, @Param("id") id: string, @Param("vendorId") vendorId: string) {
    return this.rfqs.removeVendor(user, id, vendorId);
  }

  @Post("rfqs/:id/send")
  @Permissions("rfq:send")
  send(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.rfqs.send(user, id);
  }

  @Post("rfqs/:id/close")
  @Permissions("rfq:send")
  close(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.rfqs.close(user, id);
  }

  @Post("rfqs/:id/cancel")
  @Permissions("rfq:send")
  cancel(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.rfqs.cancel(user, id);
  }

  @Post("rfqs/:id/award")
  @Permissions("quotation:award")
  award(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(awardRfqSchema)) body: AwardRfqInput) {
    return this.rfqs.award(user, id, body);
  }
}
