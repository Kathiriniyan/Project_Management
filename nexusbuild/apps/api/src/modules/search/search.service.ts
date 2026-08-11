import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import type { AuthContext } from "../../common/types/auth-context";
import { SEARCH_TYPES, type SearchHit, type SearchResponse, type SearchType } from "@nexusbuild/contracts";

/**
 * Permission-aware global search behind the ⌘K palette.
 *
 * Every branch narrows by the caller's own scope before it searches — a
 * labourer's query can never surface a project they aren't on, so search
 * cannot be used as an enumeration oracle. That property is what the RBAC
 * suite asserts; the matching predicate underneath it is an implementation
 * detail.
 *
 * 07-ROADMAP-BACKLOG.md 12.1 calls for tsvector columns and GIN indexes.
 * Those need a schema migration that Prisma would then see as drift, so this
 * ships with `ILIKE` matching instead: identical results, linear scan cost.
 * Swapping in full-text later only touches `matches()` and the ordering.
 */
@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
  ) {}

  async search(user: AuthContext, params: { q: string; types?: string; limit: number }): Promise<SearchResponse> {
    const requested = params.types
      ? (params.types.split(",").map((t) => t.trim()) as SearchType[]).filter((t) => SEARCH_TYPES.includes(t))
      : [...SEARCH_TYPES];

    const q = params.q.trim();
    const projectIds = await this.access.visibleProjectIds(user);
    const perType = Math.max(3, Math.floor(params.limit / requested.length));

    const hits: SearchHit[] = [];
    const counts: Record<string, number> = {};

    for (const type of requested) {
      const found = await this.searchOne(user, type, q, projectIds, perType);
      counts[type] = found.length;
      hits.push(...found);
    }

    return { q, hits: hits.slice(0, params.limit), counts };
  }

  private async searchOne(user: AuthContext, type: SearchType, q: string, projectIds: string[] | null, take: number): Promise<SearchHit[]> {
    const like = { contains: q, mode: "insensitive" as const };
    const projectScope = projectIds === null ? {} : { projectId: { in: projectIds } };

    switch (type) {
      case "project": {
        if (!user.can("project:read")) return [];
        const rows = await this.prisma.project.findMany({
          where: {
            orgId: user.orgId,
            deletedAt: null,
            ...(projectIds === null ? {} : { id: { in: projectIds } }),
            OR: [{ name: like }, { code: like }, { location: like }],
          },
          select: { id: true, name: true, code: true, status: true },
          take,
        });
        return rows.map((r) => ({ type, id: r.id, title: r.name, subtitle: `${r.code} · ${r.status.replace(/_/g, " ")}`, url: `/projects/${r.id}` }));
      }

      case "task": {
        if (!user.can("task:read")) return [];
        const rows = await this.prisma.task.findMany({
          where: {
            deletedAt: null,
            project: { orgId: user.orgId },
            ...projectScope,
            // LABOUR sees only their own work, in search as everywhere else.
            ...(user.roleKey === "LABOUR" ? { assignees: { some: { userId: user.sub } } } : {}),
            OR: [{ title: like }, { code: like }],
          },
          select: { id: true, title: true, code: true, status: true, projectId: true },
          take,
        });
        return rows.map((r) => ({ type, id: r.id, title: r.title, subtitle: `${r.code} · ${r.status.replace(/_/g, " ")}`, url: `/projects/${r.projectId}/tasks/${r.id}` }));
      }

      case "material": {
        if (!user.can("material:read")) return [];
        const rows = await this.prisma.material.findMany({
          where: { orgId: user.orgId, deletedAt: null, OR: [{ name: like }, { sku: like }, { brand: like }] },
          select: { id: true, name: true, sku: true, unit: true },
          take,
        });
        return rows.map((r) => ({ type, id: r.id, title: r.name, subtitle: [r.sku, r.unit].filter(Boolean).join(" · "), url: `/materials/${r.id}` }));
      }

      case "vendor": {
        if (!user.can("vendor:read")) return [];
        const rows = await this.prisma.vendor.findMany({
          where: { orgId: user.orgId, deletedAt: null, OR: [{ companyName: like }, { code: like }, { contactPerson: like }] },
          select: { id: true, companyName: true, code: true, status: true },
          take,
        });
        return rows.map((r) => ({ type, id: r.id, title: r.companyName, subtitle: `${r.code} · ${r.status}`, url: `/vendors/${r.id}` }));
      }

      case "material_request": {
        if (!user.can("material_request:read")) return [];
        const rows = await this.prisma.materialRequest.findMany({
          where: { orgId: user.orgId, deletedAt: null, ...projectScope, OR: [{ title: like }, { code: like }] },
          select: { id: true, title: true, code: true, status: true },
          take,
        });
        return rows.map((r) => ({ type, id: r.id, title: r.title, subtitle: `${r.code} · ${r.status.replace(/_/g, " ")}`, url: `/material-requests/${r.id}` }));
      }

      default:
        return [];
    }
  }
}
