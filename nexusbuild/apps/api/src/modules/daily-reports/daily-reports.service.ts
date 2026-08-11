import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { CreateDailyReportInput } from "@nexusbuild/contracts";

@Injectable()
export class DailyReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list(projectId: string) {
    return this.prisma.dailyReport.findMany({
      where: { projectId },
      include: { reporter: { select: { firstName: true, lastName: true } } },
      orderBy: { date: "desc" },
      take: 60,
    });
  }

  async create(user: AuthContext, projectId: string, input: CreateDailyReportInput) {
    const report = await this.prisma.dailyReport.upsert({
      where: { projectId_date_reportedById: { projectId, date: input.date, reportedById: user.sub } },
      update: { ...input, submittedAt: new Date() },
      create: { projectId, reportedById: user.sub, ...input, submittedAt: new Date() },
    });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "DailyReport", entityId: report.id, summary: `Filed daily report for ${new Date(input.date).toLocaleDateString()}` });
    return report;
  }
}
