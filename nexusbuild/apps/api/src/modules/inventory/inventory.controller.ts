import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { createInventoryMovementSchema, type CreateInventoryMovementInput } from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { ProjectScoped } from "../../common/decorators/project-scoped.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { InventoryService } from "./inventory.service";

@Controller("projects/:id/inventory")
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  @Permissions("inventory:read")
  @ProjectScoped("id")
  list(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.inventory.listForProject(user, id);
  }

  @Get("movements")
  @Permissions("inventory:read")
  @ProjectScoped("id")
  movements(@CurrentUser() user: AuthContext, @Param("id") id: string, @Query("materialId") materialId?: string, @Query("limit") limit = "100") {
    return this.inventory.movements(user, id, { materialId, limit: Number(limit) });
  }

  @Get("reconcile")
  @Permissions("inventory:read")
  @ProjectScoped("id")
  reconcile(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.inventory.reconcile(user, id);
  }

  @Post("movements")
  @Permissions("inventory:adjust")
  @ProjectScoped("id")
  create(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createInventoryMovementSchema)) body: CreateInventoryMovementInput) {
    return this.inventory.createMovement(user, id, body);
  }
}
