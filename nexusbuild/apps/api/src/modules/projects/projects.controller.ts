import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import {
  addProjectMemberSchema,
  changeProjectStatusSchema,
  createProjectSchema,
  updateProjectSchema,
  type AddProjectMemberInput,
  type ChangeProjectStatusInput,
  type CreateProjectInput,
  type UpdateProjectInput,
} from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { ProjectScoped } from "../../common/decorators/project-scoped.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { ProjectsService } from "./projects.service";

@Controller("projects")
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  @Permissions("project:read")
  list(@CurrentUser() user: AuthContext, @Query("page") page = "1", @Query("limit") limit = "20", @Query("q") q?: string, @Query("status") status?: string) {
    return this.projects.list(user, { page: Number(page), limit: Number(limit), q, status });
  }

  @Get(":id")
  @Permissions("project:read")
  @ProjectScoped("id")
  get(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.projects.get(user, id);
  }

  @Post()
  @Permissions("project:create")
  create(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(createProjectSchema)) body: CreateProjectInput) {
    return this.projects.create(user, body);
  }

  @Patch(":id")
  @Permissions("project:update")
  @ProjectScoped("id")
  update(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateProjectSchema)) body: UpdateProjectInput) {
    return this.projects.update(user, id, body);
  }

  @Patch(":id/status")
  @Permissions("project:change_status")
  @ProjectScoped("id")
  changeStatus(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(changeProjectStatusSchema)) body: ChangeProjectStatusInput) {
    return this.projects.changeStatus(user, id, body);
  }

  @Delete(":id")
  @Permissions("project:delete")
  @ProjectScoped("id")
  @HttpCode(204)
  async delete(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    await this.projects.delete(user, id);
  }

  @Get(":id/stats")
  @Permissions("project:read")
  @ProjectScoped("id")
  stats(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.projects.stats(user, id);
  }

  @Get(":id/members")
  @Permissions("project:read")
  @ProjectScoped("id")
  listMembers(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.projects.listMembers(user, id);
  }

  @Post(":id/members")
  @Permissions("project:manage_members")
  @ProjectScoped("id")
  addMember(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(addProjectMemberSchema)) body: AddProjectMemberInput) {
    return this.projects.addMember(user, id, body);
  }

  @Delete(":id/members/:uid")
  @Permissions("project:manage_members")
  @ProjectScoped("id")
  @HttpCode(204)
  async removeMember(@CurrentUser() user: AuthContext, @Param("id") id: string, @Param("uid") uid: string) {
    await this.projects.removeMember(user, id, uid);
  }
}
