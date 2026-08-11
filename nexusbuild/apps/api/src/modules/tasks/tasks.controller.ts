import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import {
  assignTaskSchema,
  changeTaskStatusSchema,
  createCommentSchema,
  createDependencySchema,
  createTaskSchema,
  updateTaskProgressSchema,
  updateTaskSchema,
  type AssignTaskInput,
  type ChangeTaskStatusInput,
  type CreateCommentInput,
  type CreateDependencyInput,
  type CreateTaskInput,
  type UpdateTaskInput,
  type UpdateTaskProgressInput,
} from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { ProjectScoped } from "../../common/decorators/project-scoped.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { TasksService } from "./tasks.service";

@Controller()
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get("tasks")
  @Permissions("task:read")
  list(@CurrentUser() user: AuthContext, @Query("page") page = "1", @Query("limit") limit = "20", @Query("projectId") projectId?: string, @Query("status") status?: string) {
    return this.tasks.list(user, { page: Number(page), limit: Number(limit), projectId, status });
  }

  @Get("tasks/my")
  myTasks(@CurrentUser() user: AuthContext) {
    return this.tasks.myTasks(user);
  }

  @Get("tasks/board")
  @Permissions("task:read")
  board(@CurrentUser() user: AuthContext, @Query("projectId") projectId: string) {
    return this.tasks.board(user, projectId);
  }

  @Get("projects/:id/tasks")
  @Permissions("task:read")
  @ProjectScoped("id")
  listForProject(@CurrentUser() user: AuthContext, @Param("id") id: string, @Query("page") page = "1", @Query("limit") limit = "50") {
    return this.tasks.list(user, { page: Number(page), limit: Number(limit), projectId: id });
  }

  @Post("projects/:id/tasks")
  @Permissions("task:create")
  @ProjectScoped("id")
  create(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createTaskSchema)) body: CreateTaskInput) {
    return this.tasks.create(user, id, body);
  }

  @Get("tasks/:id")
  @Permissions("task:read")
  get(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.tasks.get(user, id);
  }

  @Patch("tasks/:id")
  @Permissions("task:update")
  update(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateTaskSchema)) body: UpdateTaskInput) {
    return this.tasks.update(user, id, body);
  }

  @Delete("tasks/:id")
  @Permissions("task:delete")
  @HttpCode(204)
  async delete(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    await this.tasks.delete(user, id);
  }

  @Patch("tasks/:id/status")
  @Permissions("task:update")
  changeStatus(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(changeTaskStatusSchema)) body: ChangeTaskStatusInput) {
    return this.tasks.changeStatus(user, id, body.status, body.note);
  }

  @Patch("tasks/:id/progress")
  @Permissions("task:update_own_progress")
  updateProgress(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(updateTaskProgressSchema)) body: UpdateTaskProgressInput) {
    return this.tasks.updateProgress(user, id, body.progressPct);
  }

  @Post("tasks/:id/assignees")
  @Permissions("task:assign")
  setAssignees(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(assignTaskSchema)) body: AssignTaskInput) {
    return this.tasks.setAssignees(user, id, body);
  }

  @Delete("tasks/:id/assignees/:uid")
  @Permissions("task:assign")
  @HttpCode(204)
  async removeAssignee(@CurrentUser() user: AuthContext, @Param("id") id: string, @Param("uid") uid: string) {
    await this.tasks.removeAssignee(user, id, uid);
  }

  @Post("tasks/:id/dependencies")
  @Permissions("task:update")
  addDependency(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createDependencySchema)) body: CreateDependencyInput) {
    return this.tasks.addDependency(user, id, body);
  }

  @Get("tasks/:id/comments")
  @Permissions("comment:create")
  listComments(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.tasks.listComments(user, id);
  }

  @Post("tasks/:id/comments")
  @Permissions("comment:create")
  addComment(@CurrentUser() user: AuthContext, @Param("id") id: string, @Body(new ZodValidationPipe(createCommentSchema)) body: CreateCommentInput) {
    return this.tasks.addComment(user, id, body);
  }
}
