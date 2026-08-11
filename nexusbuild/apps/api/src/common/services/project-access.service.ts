import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { MembershipService } from "./membership.service";
import type { AuthContext } from "../types/auth-context";

/**
 * Row-level project scoping, shared by every module that hangs off a project.
 *
 * ProjectScopeGuard covers single-resource routes where the project id is in
 * the URL. List endpoints have no such id, so they must narrow the query
 * themselves — see 03-BACKEND-NESTJS.md §4.3. This service is the one place
 * that decides "which projects may this user see", so the answer can't drift
 * between the fifteen modules that need it.
 */
@Injectable()
export class ProjectAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly membership: MembershipService,
  ) {}

  /** `null` means unrestricted — a global role sees the whole organisation. */
  async visibleProjectIds(user: AuthContext): Promise<string[] | null> {
    if (user.isGlobalRole || user.can("project:read_all")) return null;

    if (user.roleKey === "CLIENT") {
      const rows = await this.prisma.project.findMany({
        where: { orgId: user.orgId, clientUserId: user.sub, deletedAt: null },
        select: { id: true },
      });
      return rows.map((r) => r.id);
    }

    const memberships = await this.membership.getForUser(user.sub);
    return memberships.map((m) => m.projectId);
  }

  /**
   * Prisma `where` fragment narrowing a model that has a `projectId` column.
   * Returns `{}` for global roles so the caller can always spread it.
   */
  async projectFilter(user: AuthContext): Promise<{ projectId?: { in: string[] } }> {
    const ids = await this.visibleProjectIds(user);
    return ids === null ? {} : { projectId: { in: ids } };
  }

  /** Throws unless the user may read/act inside this project. */
  async assertMember(user: AuthContext, projectId: string): Promise<void> {
    const ids = await this.visibleProjectIds(user);
    if (ids === null) return;
    if (!ids.includes(projectId)) {
      throw new ForbiddenException({ code: "NOT_A_PROJECT_MEMBER", message: "You are not a member of this project" });
    }
  }

  /** Resolves a project the user may act in, or 404s — never leaks existence. */
  async requireProject(user: AuthContext, projectId: string) {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, orgId: user.orgId, deletedAt: null },
      select: { id: true, orgId: true, code: true, name: true, currency: true, managerId: true },
    });
    if (!project) throw new NotFoundException({ code: "NOT_FOUND", message: "Project not found" });
    await this.assertMember(user, projectId);
    return project;
  }
}
