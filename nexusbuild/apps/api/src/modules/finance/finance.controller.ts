import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from "@nestjs/common";
import {
  createBudgetSchema,
  createCostEntrySchema,
  createInvoiceSchema,
  createVariationSchema,
  decideVariationSchema,
  recordPaymentSchema,
  reviseBudgetSchema,
  updateInvoiceSchema,
  updateVariationSchema,
  type CreateBudgetInput,
  type CreateCostEntryInput,
  type CreateInvoiceInput,
  type CreateVariationInput,
  type DecideVariationInput,
  type RecordPaymentInput,
  type ReviseBudgetInput,
  type UpdateInvoiceInput,
  type UpdateVariationInput,
} from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { ProjectScoped } from "../../common/decorators/project-scoped.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { BudgetsService } from "./budgets.service";
import { CostsService } from "./costs.service";
import { VariationsService } from "./variations.service";
import { InvoicesService } from "./invoices.service";

@Controller()
export class FinanceController {
  constructor(
    private readonly budgets: BudgetsService,
    private readonly costs: CostsService,
    private readonly variations: VariationsService,
    private readonly invoices: InvoicesService,
  ) {}

  // ─── Budgets & BOQ ──────────────────────────────────────────────────────

  @Get("projects/:id/budgets")
  @Permissions("budget:read")
  @ProjectScoped("id")
  listBudgets(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.budgets.list(user, id);
  }

  @Get("projects/:id/budget")
  @Permissions("budget:read")
  @ProjectScoped("id")
  activeBudget(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.budgets.active(user, id);
  }

  @Post("projects/:id/budgets")
  @Permissions("budget:manage")
  @ProjectScoped("id")
  createBudget(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createBudgetSchema)) body: CreateBudgetInput) {
    return this.budgets.create(user, id, body);
  }

  @Post("projects/:id/budgets/revise")
  @Permissions("budget:manage")
  @ProjectScoped("id")
  reviseBudget(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(reviseBudgetSchema)) body: ReviseBudgetInput) {
    return this.budgets.revise(user, id, body);
  }

  @Post("budgets/:id/approve")
  @Permissions("budget:manage")
  approveBudget(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.budgets.approve(user, id);
  }

  @Get("projects/:id/budget-vs-actual")
  @Permissions("budget:read")
  @ProjectScoped("id")
  budgetVsActual(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.budgets.budgetVsActual(user, id);
  }

  // ─── Costs ──────────────────────────────────────────────────────────────

  @Get("projects/:id/costs")
  @Permissions("cost:read")
  @ProjectScoped("id")
  listCosts(
    @CurrentUser() user: AuthContext,
    @Param("id") id: string,
    @Query("page") page = "1",
    @Query("limit") limit = "50",
    @Query("category") category?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    return this.costs.list(user, id, { page: Number(page), limit: Number(limit), category, from: from ? new Date(from) : undefined, to: to ? new Date(to) : undefined });
  }

  @Get("projects/:id/costs/by-category")
  @Permissions("cost:read")
  @ProjectScoped("id")
  costsByCategory(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.costs.byCategory(user, id);
  }

  @Post("projects/:id/costs")
  @Permissions("cost:create")
  @ProjectScoped("id")
  createCost(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createCostEntrySchema)) body: CreateCostEntryInput) {
    return this.costs.create(user, id, body);
  }

  @Delete("projects/:id/costs/:costId")
  @Permissions("cost:create")
  deleteCost(@CurrentUser() user: AuthContext, @Param("id") id: string, @Param("costId") costId: string) {
    return this.costs.delete(user, id, costId);
  }

  // ─── Variations ─────────────────────────────────────────────────────────

  @Get("projects/:id/variations")
  @Permissions("variation:manage")
  @ProjectScoped("id")
  listVariations(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.variations.list(user, id);
  }

  @Get("projects/:id/variations/summary")
  @Permissions("variation:manage")
  @ProjectScoped("id")
  variationSummary(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.variations.summary(user, id);
  }

  @Post("projects/:id/variations")
  @Permissions("variation:manage")
  @ProjectScoped("id")
  createVariation(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createVariationSchema)) body: CreateVariationInput) {
    return this.variations.create(user, id, body);
  }

  @Get("variations/:id")
  @Permissions("variation:manage")
  getVariation(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.variations.get(user, id);
  }

  @Patch("variations/:id")
  @Permissions("variation:manage")
  updateVariation(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateVariationSchema)) body: UpdateVariationInput) {
    return this.variations.update(user, id, body);
  }

  @Post("variations/:id/submit")
  @Permissions("variation:manage")
  submitVariation(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.variations.submit(user, id);
  }

  @Post("variations/:id/decide")
  @Permissions("variation:manage")
  decideVariation(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(decideVariationSchema)) body: DecideVariationInput) {
    return this.variations.decide(user, id, body);
  }

  // ─── Invoices & payments ────────────────────────────────────────────────

  @Get("invoices")
  @Permissions("invoice:read")
  listInvoices(
    @CurrentUser() user: AuthContext,
    @Query("page") page = "1",
    @Query("limit") limit = "20",
    @Query("projectId") projectId?: string,
    @Query("vendorId") vendorId?: string,
    @Query("status") status?: string,
    @Query("direction") direction?: string,
    @Query("overdue") overdue?: string,
  ) {
    return this.invoices.list(user, { page: Number(page), limit: Number(limit), projectId, vendorId, status, direction, overdue: overdue === "true" });
  }

  @Post("invoices")
  @Permissions("invoice:manage")
  createInvoice(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(createInvoiceSchema)) body: CreateInvoiceInput) {
    return this.invoices.create(user, body);
  }

  @Get("invoices/:id")
  @Permissions("invoice:read")
  getInvoice(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.invoices.get(user, id);
  }

  @Patch("invoices/:id")
  @Permissions("invoice:manage")
  updateInvoice(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateInvoiceSchema)) body: UpdateInvoiceInput) {
    return this.invoices.update(user, id, body);
  }

  @Post("invoices/:id/send")
  @Permissions("invoice:manage")
  sendInvoice(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.invoices.send(user, id);
  }

  @Post("invoices/:id/void")
  @Permissions("invoice:manage")
  voidInvoice(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.invoices.void(user, id);
  }

  @Post("invoices/:id/payments")
  @Permissions("payment:record")
  recordPayment(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(recordPaymentSchema)) body: RecordPaymentInput) {
    return this.invoices.recordPayment(user, id, body);
  }
}
