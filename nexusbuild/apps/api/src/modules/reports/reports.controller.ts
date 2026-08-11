import { Controller, Get, Header, Param, Query } from "@nestjs/common";
import { REPORT_KEYS, searchQuerySchema, type ReportKey } from "@nexusbuild/contracts";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Raw } from "../../common/decorators/raw.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ReportsService } from "./reports.service";
import { DashboardService } from "./dashboard.service";
import { SearchService } from "../search/search.service";

@Controller()
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly dashboard: DashboardService,
    private readonly search: SearchService,
  ) {}

  /** Role-aware payload — no permission gate, the contents are scoped instead. */
  @Get("dashboard/summary")
  summary(@CurrentUser() user: AuthContext) {
    return this.dashboard.summary(user);
  }

  @Get("search")
  searchAll(@CurrentUser() user: AuthContext, @Query("q") q = "", @Query("types") types?: string, @Query("limit") limit = "20") {
    const parsed = searchQuerySchema.safeParse({ q, types, limit });
    if (!parsed.success) return { q, hits: [], counts: {} };
    return this.search.search(user, parsed.data);
  }

  @Get("reports")
  @Permissions("report:export")
  listReports() {
    return REPORT_KEYS.map((key) => ({ key, title: key.replace(/-/g, " ") }));
  }

  @Get("reports/:key")
  @Permissions("report:export")
  build(
    @CurrentUser() user: AuthContext,
    @Param("key") key: ReportKey,
    @Query("projectId") projectId?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    return this.reports.build(user, key, { projectId, from: from ? new Date(from) : undefined, to: to ? new Date(to) : undefined });
  }

  @Get("reports/:key/export")
  @Permissions("report:export")
  @Raw()
  @Header("content-type", "text/csv; charset=utf-8")
  async export(
    @CurrentUser() user: AuthContext,
    @Param("key") key: ReportKey,
    @Query("projectId") projectId?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    const { csv } = await this.reports.export(user, key, { projectId, from: from ? new Date(from) : undefined, to: to ? new Date(to) : undefined });
    return csv;
  }
}
