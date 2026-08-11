import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../infra/prisma/prisma.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { MarkAttendanceInput, SelfCheckinInput } from "@nexusbuild/contracts";

@Injectable()
export class AttendanceService {
  constructor(private readonly prisma: PrismaService) {}

  async mark(user: AuthContext, projectId: string, input: MarkAttendanceInput) {
    const day = new Date(input.date);
    day.setUTCHours(0, 0, 0, 0);
    return this.prisma.attendance.upsert({
      where: { projectId_userId_date: { projectId, userId: input.userId, date: day } },
      update: { status: input.status, notes: input.notes, markedById: user.sub },
      create: { projectId, userId: input.userId, date: day, status: input.status, notes: input.notes, markedById: user.sub },
    });
  }

  async selfCheckin(user: AuthContext, input: SelfCheckinInput) {
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    return this.prisma.attendance.upsert({
      where: { projectId_userId_date: { projectId: input.projectId, userId: user.sub, date: day } },
      update: { checkInAt: new Date(), checkInLat: input.lat, checkInLng: input.lng, status: "PRESENT" },
      create: { projectId: input.projectId, userId: user.sub, date: day, checkInAt: new Date(), checkInLat: input.lat, checkInLng: input.lng, status: "PRESENT" },
    });
  }

  async selfCheckout(user: AuthContext, projectId: string) {
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    return this.prisma.attendance.update({
      where: { projectId_userId_date: { projectId, userId: user.sub, date: day } },
      data: { checkOutAt: new Date() },
    });
  }

  async monthlyGrid(projectId: string, year: number, month: number) {
    const from = new Date(Date.UTC(year, month - 1, 1));
    const to = new Date(Date.UTC(year, month, 0, 23, 59, 59));
    return this.prisma.attendance.findMany({
      where: { projectId, date: { gte: from, lte: to } },
      include: { user: { select: { id: true, firstName: true, lastName: true } } },
      orderBy: { date: "asc" },
    });
  }

  async read(user: AuthContext, projectId: string) {
    const where = user.roleKey === "LABOUR" || user.roleKey === "SUPERVISOR" ? { projectId, userId: user.sub } : { projectId };
    return this.prisma.attendance.findMany({ where, orderBy: { date: "desc" }, take: 60 });
  }
}
