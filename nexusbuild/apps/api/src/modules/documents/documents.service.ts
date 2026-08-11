import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { ProjectAccessService } from "../../common/services/project-access.service";
import { AuditService } from "../audit/audit.service";
import { NotificationsService } from "../notifications/notifications.service";
import type { AuthContext } from "../../common/types/auth-context";
import type { AddDocumentVersionInput, CreateDocumentInput, UpdateDocumentInput } from "@nexusbuild/contracts";

const documentInclude = {
  project: { select: { id: true, name: true, code: true } },
  vendor: { select: { id: true, companyName: true } },
  versions: {
    include: { attachments: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } } },
    orderBy: { version: "desc" },
  },
} satisfies Prisma.DocumentInclude;

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(user: AuthContext, params: { page: number; limit: number; projectId?: string; vendorId?: string; folder?: string; category?: string; q?: string }) {
    const projectIds = await this.access.visibleProjectIds(user);

    const where: Prisma.DocumentWhereInput = {
      orgId: user.orgId,
      deletedAt: null,
      // Org-level documents (no project) stay visible; project documents are scoped.
      ...(projectIds === null ? {} : { OR: [{ projectId: null }, { projectId: { in: projectIds } }] }),
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.vendorId ? { vendorId: params.vendorId } : {}),
      ...(params.folder ? { folder: params.folder } : {}),
      ...(params.category ? { category: params.category } : {}),
      ...(params.q ? { name: { contains: params.q, mode: "insensitive" } } : {}),
      ...(user.can("document:manage") ? {} : { isConfidential: false }),
    };

    const [data, total] = await Promise.all([
      this.prisma.document.findMany({ where, include: documentInclude, orderBy: { updatedAt: "desc" }, skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.document.count({ where }),
    ]);
    return { data, meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  /** Distinct folders under a scope, so the browser can render a tree without a second model. */
  async folders(user: AuthContext, projectId?: string) {
    if (projectId) await this.access.requireProject(user, projectId);
    const rows = await this.prisma.document.groupBy({
      by: ["folder"],
      where: { orgId: user.orgId, deletedAt: null, ...(projectId ? { projectId } : {}) },
      _count: true,
    });
    return rows.map((r) => ({ folder: r.folder, count: r._count })).sort((a, b) => a.folder.localeCompare(b.folder));
  }

  async get(user: AuthContext, id: string) {
    const document = await this.prisma.document.findFirst({ where: { id, orgId: user.orgId, deletedAt: null }, include: documentInclude });
    if (!document) throw new NotFoundException({ code: "NOT_FOUND", message: "Document not found" });
    if (document.projectId) await this.access.assertMember(user, document.projectId);
    if (document.isConfidential && !user.can("document:manage")) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Document not found" });
    }
    return document;
  }

  async create(user: AuthContext, input: CreateDocumentInput) {
    if (input.projectId) await this.access.requireProject(user, input.projectId);
    await this.assertFileUsable(user, input.fileId);

    const document = await this.prisma.$transaction(async (tx) => {
      const created = await tx.document.create({
        data: {
          orgId: user.orgId,
          projectId: input.projectId,
          vendorId: input.vendorId,
          folder: normaliseFolder(input.folder),
          name: input.name,
          category: input.category,
          description: input.description,
          expiresAt: input.expiresAt,
          isConfidential: input.isConfidential,
          currentVersion: 1,
        },
      });
      const version = await tx.documentVersion.create({ data: { documentId: created.id, version: 1, fileId: input.fileId, uploadedById: user.sub } });
      await tx.fileObject.update({ where: { id: input.fileId }, data: { documentVersionId: version.id } });
      return created;
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "Document", entityId: document.id, summary: `Uploaded document "${document.name}"` });
    return this.get(user, document.id);
  }

  async update(user: AuthContext, id: string, input: UpdateDocumentInput) {
    const document = await this.get(user, id);
    const updated = await this.prisma.document.update({
      where: { id },
      data: { ...input, ...(input.folder ? { folder: normaliseFolder(input.folder) } : {}) },
      include: documentInclude,
    });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Document", entityId: id, summary: `Updated document "${document.name}"` });
    return updated;
  }

  /** New versions never overwrite: the old file object stays attached to its own version row. */
  async addVersion(user: AuthContext, id: string, input: AddDocumentVersionInput) {
    const document = await this.get(user, id);
    await this.assertFileUsable(user, input.fileId);

    await this.prisma.$transaction(async (tx) => {
      const nextVersion = document.currentVersion + 1;
      const version = await tx.documentVersion.create({
        data: { documentId: id, version: nextVersion, fileId: input.fileId, changeNote: input.changeNote, uploadedById: user.sub },
      });
      await tx.fileObject.update({ where: { id: input.fileId }, data: { documentVersionId: version.id } });
      await tx.document.update({ where: { id }, data: { currentVersion: nextVersion } });
    });

    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Document", entityId: id, summary: `Added v${document.currentVersion + 1} of "${document.name}"` });
    return this.get(user, id);
  }

  async delete(user: AuthContext, id: string) {
    const document = await this.get(user, id);
    await this.prisma.document.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "DELETE", entityType: "Document", entityId: id, summary: `Deleted document "${document.name}"` });
  }

  /**
   * Nightly: warn on documents expiring within 30 days. Permits and insurance
   * certificates lapsing unnoticed is the failure this exists to prevent.
   */
  async notifyExpiring(orgId: string, withinDays = 30): Promise<number> {
    const horizon = new Date();
    horizon.setDate(horizon.getDate() + withinDays);

    const expiring = await this.prisma.document.findMany({
      where: { orgId, deletedAt: null, expiresAt: { not: null, lte: horizon, gte: new Date() } },
      select: { id: true, name: true, expiresAt: true, projectId: true },
    });
    if (expiring.length === 0) return 0;

    const admins = await this.prisma.user.findMany({ where: { orgId, status: "ACTIVE", role: { key: { in: ["ADMIN", "SUPER_ADMIN"] } } }, select: { id: true } });

    for (const document of expiring) {
      const managers = document.projectId
        ? await this.prisma.projectMember.findMany({ where: { projectId: document.projectId, leftAt: null, projectRole: "MANAGER" }, select: { userId: true } })
        : [];

      await this.notifications.dispatch({
        orgId,
        type: "SYSTEM_ANNOUNCEMENT",
        recipients: [...admins.map((a) => a.id), ...managers.map((m) => m.userId)],
        title: "Document expiring soon",
        body: `"${document.name}" expires on ${document.expiresAt!.toISOString().slice(0, 10)}`,
        entityType: "Document",
        entityId: document.id,
        actionUrl: `/documents/${document.id}`,
        priority: "HIGH",
      });
    }
    return expiring.length;
  }

  private async assertFileUsable(user: AuthContext, fileId: string) {
    const file = await this.prisma.fileObject.findFirst({ where: { id: fileId, orgId: user.orgId, deletedAt: null } });
    if (!file) throw new NotFoundException({ code: "NOT_FOUND", message: "File not found" });
    if (file.status !== "READY") throw new BadRequestException({ code: "VALIDATION_ERROR", message: "That upload has not finished processing yet" });
  }
}

function normaliseFolder(folder: string): string {
  const trimmed = `/${folder.replace(/^\/+|\/+$/g, "")}`;
  return trimmed === "/" ? "/" : trimmed;
}
