import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { PROJECT_ID_PARAM_KEY, PROJECT_SCOPED_KEY } from "../decorators/project-scoped.decorator";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import { MembershipService } from "../services/membership.service";
import type { AuthContext } from "../types/auth-context";

/**
 * Resolves the project a request touches (param → body → query) and,
 * for non-global roles, requires an active ProjectMember row. Global
 * roles (SUPER_ADMIN, ADMIN, PROCUREMENT) bypass this entirely.
 *
 * This guard protects single-resource routes. List routes must ALSO be
 * row-filtered in the repository layer — see buildProjectWhere() pattern
 * in 03-BACKEND-NESTJS.md §4.3. This guard alone does not filter lists.
 */
@Injectable()
export class ProjectScopeGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly membership: MembershipService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;

    const isScoped = this.reflector.getAllAndOverride<boolean>(PROJECT_SCOPED_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (!isScoped) return true;

    const paramName = this.reflector.getAllAndOverride<string>(PROJECT_ID_PARAM_KEY, [ctx.getHandler(), ctx.getClass()]) ?? "projectId";

    const request = ctx.switchToHttp().getRequest();
    const user: AuthContext = request.user;
    if (user.isGlobalRole) return true;

    const projectId: string | undefined = request.params?.[paramName] ?? request.body?.[paramName] ?? request.query?.[paramName];

    if (!projectId) return true; // not a project-scoped route in this request

    const memberships = await this.membership.getForUser(user.sub);
    const match = memberships.find((m) => m.projectId === projectId);
    if (!match) {
      throw new ForbiddenException({ code: "NOT_A_PROJECT_MEMBER", message: "You are not a member of this project" });
    }

    request.projectRole = match.projectRole;
    return true;
  }
}
