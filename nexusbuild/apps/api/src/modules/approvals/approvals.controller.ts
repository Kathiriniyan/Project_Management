import { Body, Controller, Get, Put } from "@nestjs/common";
import { approvalChainSchema, type ApprovalChainInput } from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { ApprovalsService } from "./approvals.service";

@Controller()
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get("my-approvals")
  @Permissions("material_request:approve")
  mine(@CurrentUser() user: AuthContext) {
    return this.approvals.pendingForUser(user);
  }

  @Get("my-approvals/count")
  @Permissions("material_request:approve")
  async count(@CurrentUser() user: AuthContext) {
    return { count: await this.approvals.pendingCountForUser(user) };
  }

  @Get("settings/approval-chain")
  @Permissions("settings:manage")
  async getChain(@CurrentUser() user: AuthContext) {
    return { steps: await this.approvals.getChain(user.orgId) };
  }

  @Put("settings/approval-chain")
  @Permissions("settings:manage")
  async setChain(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(approvalChainSchema)) body: ApprovalChainInput) {
    return { steps: await this.approvals.setChain(user.orgId, body.steps) };
  }
}
