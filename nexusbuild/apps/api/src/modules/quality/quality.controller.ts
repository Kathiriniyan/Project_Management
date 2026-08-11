import { Body, Controller, Get, Param, Patch, Post, Query } from "@nestjs/common";
import {
  allocateEquipmentSchema,
  assignSnagSchema,
  changeSnagStatusSchema,
  conductInspectionSchema,
  createEquipmentSchema,
  createIncidentSchema,
  createInspectionSchema,
  createSnagSchema,
  returnEquipmentSchema,
  updateEquipmentSchema,
  updateIncidentSchema,
  updateSnagSchema,
  type AllocateEquipmentInput,
  type AssignSnagInput,
  type ChangeSnagStatusInput,
  type ConductInspectionInput,
  type CreateEquipmentInput,
  type CreateIncidentInput,
  type CreateInspectionInput,
  type CreateSnagInput,
  type ReturnEquipmentInput,
  type UpdateEquipmentInput,
  type UpdateIncidentInput,
  type UpdateSnagInput,
} from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { ProjectScoped } from "../../common/decorators/project-scoped.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { InspectionsService } from "./inspections.service";
import { SnagsService } from "./snags.service";
import { IncidentsService } from "./incidents.service";
import { EquipmentService } from "./equipment.service";

@Controller()
export class QualityController {
  constructor(
    private readonly inspections: InspectionsService,
    private readonly snags: SnagsService,
    private readonly incidents: IncidentsService,
    private readonly equipment: EquipmentService,
  ) {}

  // ─── Inspections ────────────────────────────────────────────────────────

  @Get("inspections")
  @Permissions("inspection:read")
  listInspections(@CurrentUser() user: AuthContext, @Query("page") page = "1", @Query("limit") limit = "20", @Query("projectId") projectId?: string, @Query("result") result?: string) {
    return this.inspections.list(user, { page: Number(page), limit: Number(limit), projectId, result });
  }

  @Post("projects/:id/inspections")
  @Permissions("inspection:create")
  @ProjectScoped("id")
  createInspection(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createInspectionSchema)) body: CreateInspectionInput) {
    return this.inspections.create(user, id, body);
  }

  @Get("inspections/:id")
  @Permissions("inspection:read")
  getInspection(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.inspections.get(user, id);
  }

  @Post("inspections/:id/conduct")
  @Permissions("inspection:create")
  conduct(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(conductInspectionSchema)) body: ConductInspectionInput) {
    return this.inspections.conduct(user, id, body);
  }

  // ─── Snags ──────────────────────────────────────────────────────────────

  @Get("snags")
  @Permissions("snag:read")
  listSnags(
    @CurrentUser() user: AuthContext,
    @Query("page") page = "1",
    @Query("limit") limit = "20",
    @Query("projectId") projectId?: string,
    @Query("status") status?: string,
    @Query("severity") severity?: string,
    @Query("mine") mine?: string,
  ) {
    return this.snags.list(user, { page: Number(page), limit: Number(limit), projectId, status, severity, assignedToMe: mine === "true" });
  }

  @Get("projects/:id/snags/summary")
  @Permissions("snag:read")
  @ProjectScoped("id")
  snagSummary(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.snags.summary(user, id);
  }

  @Post("projects/:id/snags")
  @Permissions("snag:create")
  @ProjectScoped("id")
  createSnag(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createSnagSchema)) body: CreateSnagInput) {
    return this.snags.create(user, id, body);
  }

  @Get("snags/:id")
  @Permissions("snag:read")
  getSnag(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.snags.get(user, id);
  }

  @Patch("snags/:id")
  @Permissions("snag:create")
  updateSnag(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateSnagSchema)) body: UpdateSnagInput) {
    return this.snags.update(user, id, body);
  }

  @Post("snags/:id/assign")
  @Permissions("snag:assign")
  assignSnag(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(assignSnagSchema)) body: AssignSnagInput) {
    return this.snags.assign(user, id, body);
  }

  @Post("snags/:id/status")
  @Permissions("snag:resolve")
  changeSnagStatus(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(changeSnagStatusSchema)) body: ChangeSnagStatusInput) {
    return this.snags.changeStatus(user, id, body);
  }

  // ─── Safety incidents ───────────────────────────────────────────────────

  @Get("incidents")
  @Permissions("incident:read")
  listIncidents(
    @CurrentUser() user: AuthContext,
    @Query("page") page = "1",
    @Query("limit") limit = "20",
    @Query("projectId") projectId?: string,
    @Query("severity") severity?: string,
    @Query("open") open?: string,
  ) {
    return this.incidents.list(user, { page: Number(page), limit: Number(limit), projectId, severity, openOnly: open === "true" });
  }

  @Post("projects/:id/incidents")
  @Permissions("incident:report")
  @ProjectScoped("id")
  createIncident(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createIncidentSchema)) body: CreateIncidentInput) {
    return this.incidents.create(user, id, body);
  }

  @Get("projects/:id/incidents/stats")
  @Permissions("incident:read")
  @ProjectScoped("id")
  incidentStats(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.incidents.stats(user, id);
  }

  @Get("incidents/:id")
  @Permissions("incident:read")
  getIncident(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.incidents.get(user, id);
  }

  @Patch("incidents/:id")
  @Permissions("incident:manage")
  updateIncident(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateIncidentSchema)) body: UpdateIncidentInput) {
    return this.incidents.update(user, id, body);
  }

  // ─── Equipment ──────────────────────────────────────────────────────────

  @Get("equipment")
  @Permissions("equipment:read")
  listEquipment(@CurrentUser() user: AuthContext, @Query("page") page = "1", @Query("limit") limit = "20", @Query("status") status?: string, @Query("q") q?: string) {
    return this.equipment.list(user, { page: Number(page), limit: Number(limit), status, q });
  }

  @Post("equipment")
  @Permissions("equipment:manage")
  createEquipment(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(createEquipmentSchema)) body: CreateEquipmentInput) {
    return this.equipment.create(user, body);
  }

  @Get("projects/:id/equipment")
  @Permissions("equipment:read")
  @ProjectScoped("id")
  projectEquipment(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.equipment.listForProject(user, id);
  }

  @Get("equipment/:id")
  @Permissions("equipment:read")
  getEquipment(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.equipment.get(user, id);
  }

  @Patch("equipment/:id")
  @Permissions("equipment:manage")
  updateEquipment(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateEquipmentSchema)) body: UpdateEquipmentInput) {
    return this.equipment.update(user, id, body);
  }

  @Post("equipment/:id/allocate")
  @Permissions("equipment:allocate")
  allocate(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(allocateEquipmentSchema)) body: AllocateEquipmentInput) {
    return this.equipment.allocate(user, id, body);
  }

  @Post("equipment-allocations/:id/return")
  @Permissions("equipment:allocate")
  returnEquipment(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(returnEquipmentSchema)) body: ReturnEquipmentInput) {
    return this.equipment.returnEquipment(user, id, body);
  }
}
