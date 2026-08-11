import { Body, Controller, Get, Header, Param, Patch, Post, Query } from "@nestjs/common";
import {
  cancelPurchaseOrderSchema,
  createGoodsReceiptSchema,
  createPurchaseOrderSchema,
  updatePurchaseOrderSchema,
  type CancelPurchaseOrderInput,
  type CreateGoodsReceiptInput,
  type CreatePurchaseOrderInput,
  type UpdatePurchaseOrderInput,
} from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Raw } from "../../common/decorators/raw.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { PurchaseOrdersService } from "./purchase-orders.service";

@Controller("purchase-orders")
export class PurchaseOrdersController {
  constructor(private readonly orders: PurchaseOrdersService) {}

  @Get()
  @Permissions("purchase_order:create")
  list(
    @CurrentUser() user: AuthContext,
    @Query("page") page = "1",
    @Query("limit") limit = "20",
    @Query("projectId") projectId?: string,
    @Query("vendorId") vendorId?: string,
    @Query("status") status?: string,
    @Query("q") q?: string,
  ) {
    return this.orders.list(user, { page: Number(page), limit: Number(limit), projectId, vendorId, status, q });
  }

  @Post()
  @Permissions("purchase_order:create")
  create(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(createPurchaseOrderSchema)) body: CreatePurchaseOrderInput) {
    return this.orders.create(user, body);
  }

  @Get(":id")
  @Permissions("purchase_order:create")
  get(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.orders.get(user, id);
  }

  /** Print-ready document — served as raw HTML, outside the JSON envelope. */
  @Get(":id/document")
  @Permissions("purchase_order:create")
  @Raw()
  @Header("content-type", "text/html; charset=utf-8")
  document(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.orders.document(user, id);
  }

  @Patch(":id")
  @Permissions("purchase_order:create")
  update(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updatePurchaseOrderSchema)) body: UpdatePurchaseOrderInput) {
    return this.orders.update(user, id, body);
  }

  @Post(":id/issue")
  @Permissions("purchase_order:issue")
  issue(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.orders.issue(user, id);
  }

  @Post(":id/acknowledge")
  @Permissions("purchase_order:issue")
  acknowledge(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.orders.acknowledge(user, id);
  }

  @Post(":id/cancel")
  @Permissions("purchase_order:issue")
  cancel(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(cancelPurchaseOrderSchema)) body: CancelPurchaseOrderInput) {
    return this.orders.cancel(user, id, body);
  }

  @Post(":id/close")
  @Permissions("purchase_order:issue")
  close(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.orders.close(user, id);
  }

  @Get(":id/receipts")
  @Permissions("goods_receipt:create")
  listReceipts(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.orders.listReceipts(user, id);
  }

  @Post(":id/receipts")
  @Permissions("goods_receipt:create")
  receive(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createGoodsReceiptSchema)) body: CreateGoodsReceiptInput) {
    return this.orders.receive(user, id, body);
  }
}
