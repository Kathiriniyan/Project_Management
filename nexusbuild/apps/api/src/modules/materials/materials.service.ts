import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infra/prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { parseCsv } from "./csv";
import type { AuthContext } from "../../common/types/auth-context";
import {
  MATERIAL_UNITS,
  type CreateMaterialCategoryInput,
  type CreateMaterialInput,
  type ImportMaterialsInput,
  type ImportResult,
  type ImportRowError,
  type UpdateMaterialInput,
} from "@nexusbuild/contracts";

const materialInclude = {
  category: { select: { id: true, name: true } },
  vendor: { select: { id: true, companyName: true, code: true } },
} satisfies Prisma.MaterialInclude;

const IMPORT_COLUMNS = ["name", "sku", "category", "vendorCode", "unit", "unitPrice", "currency", "taxRatePct", "stockQty", "reorderLevel", "brand", "description"] as const;

@Injectable()
export class MaterialsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ─── Categories ─────────────────────────────────────────────────────────

  async listCategories(user: AuthContext) {
    const rows = await this.prisma.materialCategory.findMany({
      where: { orgId: user.orgId },
      include: { _count: { select: { materials: true } } },
      orderBy: { name: "asc" },
    });

    // Flat rows → tree, so the UI never has to reassemble it.
    type Node = (typeof rows)[number] & { children: Node[] };
    const byId = new Map<string, Node>(rows.map((r) => [r.id, { ...r, children: [] }]));
    const roots: Node[] = [];
    for (const node of byId.values()) {
      if (node.parentId && byId.has(node.parentId)) byId.get(node.parentId)!.children.push(node);
      else roots.push(node);
    }
    return roots;
  }

  async createCategory(user: AuthContext, input: CreateMaterialCategoryInput) {
    const slug = slugify(input.name);
    const existing = await this.prisma.materialCategory.findUnique({ where: { orgId_slug: { orgId: user.orgId, slug } } });
    if (existing) throw new BadRequestException({ code: "VALIDATION_ERROR", message: `A category named "${input.name}" already exists` });

    return this.prisma.materialCategory.create({ data: { orgId: user.orgId, slug, name: input.name, parentId: input.parentId, iconKey: input.iconKey } });
  }

  async deleteCategory(user: AuthContext, id: string) {
    const category = await this.prisma.materialCategory.findFirst({ where: { id, orgId: user.orgId }, include: { _count: { select: { materials: true, children: true } } } });
    if (!category) throw new NotFoundException({ code: "NOT_FOUND", message: "Category not found" });
    if (category._count.materials > 0 || category._count.children > 0) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Category is not empty — move its materials and sub-categories first" });
    }
    await this.prisma.materialCategory.delete({ where: { id } });
  }

  // ─── Materials ──────────────────────────────────────────────────────────

  async list(user: AuthContext, params: { page: number; limit: number; q?: string; categoryId?: string; vendorId?: string; lowStock?: boolean }) {
    const where: Prisma.MaterialWhereInput = {
      orgId: user.orgId,
      deletedAt: null,
      ...(params.categoryId ? { categoryId: params.categoryId } : {}),
      ...(params.vendorId ? { vendorId: params.vendorId } : {}),
      ...(params.q
        ? { OR: [{ name: { contains: params.q, mode: "insensitive" } }, { sku: { contains: params.q, mode: "insensitive" } }, { brand: { contains: params.q, mode: "insensitive" } }] }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.material.findMany({ where, include: materialInclude, orderBy: { name: "asc" }, skip: (params.page - 1) * params.limit, take: params.limit }),
      this.prisma.material.count({ where }),
    ]);

    // reorderLevel is a nullable column, so "below reorder level" can't be a
    // Prisma column-to-column comparison — filter the page in memory.
    const data = params.lowStock ? rows.filter((m) => m.reorderLevel !== null && Number(m.stockQty) <= Number(m.reorderLevel)) : rows;

    return { data, meta: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  async lowStock(user: AuthContext) {
    const rows = await this.prisma.material.findMany({
      where: { orgId: user.orgId, deletedAt: null, isActive: true, reorderLevel: { not: null } },
      include: materialInclude,
      orderBy: { name: "asc" },
    });
    return rows.filter((m) => Number(m.stockQty) <= Number(m.reorderLevel));
  }

  async get(user: AuthContext, id: string) {
    const material = await this.prisma.material.findFirst({ where: { id, orgId: user.orgId, deletedAt: null }, include: materialInclude });
    if (!material) throw new NotFoundException({ code: "NOT_FOUND", message: "Material not found" });
    return material;
  }

  async create(user: AuthContext, input: CreateMaterialInput) {
    const material = await this.prisma.material.create({ data: { orgId: user.orgId, ...input }, include: materialInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "Material", entityId: material.id, summary: `Created material ${material.name}` });
    return material;
  }

  async update(user: AuthContext, id: string, input: UpdateMaterialInput) {
    await this.get(user, id);
    const material = await this.prisma.material.update({ where: { id }, data: input, include: materialInclude });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "UPDATE", entityType: "Material", entityId: id, summary: `Updated material ${material.name}` });
    return material;
  }

  async delete(user: AuthContext, id: string) {
    const material = await this.get(user, id);
    await this.prisma.material.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "DELETE", entityType: "Material", entityId: id, summary: `Deleted material ${material.name}` });
  }

  // ─── CSV import ─────────────────────────────────────────────────────────

  /**
   * Two-pass import: every row is validated first and the whole file is
   * rejected if any row fails, so a 500-row upload can never leave the
   * catalog half-populated. `dryRun` returns the same error report without
   * writing, which is what the preview screen calls.
   */
  async importCsv(user: AuthContext, input: ImportMaterialsInput): Promise<ImportResult> {
    const rows = parseCsv(input.csv);
    if (rows.length < 2) throw new BadRequestException({ code: "VALIDATION_ERROR", message: "CSV needs a header row and at least one data row" });

    const header = rows[0]!.map((h) => h.trim());
    const missing = ["name", "unit"].filter((required) => !header.includes(required));
    if (missing.length > 0) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: `CSV is missing required column(s): ${missing.join(", ")}`, details: { expected: IMPORT_COLUMNS } });
    }

    const [categories, vendors] = await Promise.all([
      this.prisma.materialCategory.findMany({ where: { orgId: user.orgId }, select: { id: true, name: true, slug: true } }),
      this.prisma.vendor.findMany({ where: { orgId: user.orgId, deletedAt: null }, select: { id: true, code: true, companyName: true } }),
    ]);
    const categoryBySlug = new Map(categories.map((c) => [c.slug, c.id]));
    const vendorByCode = new Map(vendors.map((v) => [v.code.toLowerCase(), v.id]));

    const errors: ImportRowError[] = [];
    const parsed: Prisma.MaterialCreateManyInput[] = [];

    for (let r = 1; r < rows.length; r += 1) {
      const rowNumber = r + 1; // 1-indexed, counting the header — matches what the user sees in Excel
      const cells = rows[r]!;
      const value = (column: string) => (cells[header.indexOf(column)] ?? "").trim();

      const name = value("name");
      if (!name) errors.push({ row: rowNumber, column: "name", message: "Name is required" });

      const unitRaw = value("unit").toUpperCase();
      if (!MATERIAL_UNITS.includes(unitRaw as (typeof MATERIAL_UNITS)[number])) {
        errors.push({ row: rowNumber, column: "unit", message: `Unit must be one of ${MATERIAL_UNITS.join(", ")}` });
      }

      const unitPrice = numberOrError(value("unitPrice"), rowNumber, "unitPrice", errors, 0);
      const taxRatePct = numberOrError(value("taxRatePct"), rowNumber, "taxRatePct", errors, 0);
      const stockQty = numberOrError(value("stockQty"), rowNumber, "stockQty", errors, 0);
      const reorderRaw = value("reorderLevel");
      const reorderLevel = reorderRaw === "" ? null : numberOrError(reorderRaw, rowNumber, "reorderLevel", errors, 0);

      const categoryName = value("category");
      let categoryId: string | undefined;
      if (categoryName) {
        categoryId = categoryBySlug.get(slugify(categoryName));
        if (!categoryId) errors.push({ row: rowNumber, column: "category", message: `Unknown category "${categoryName}" — create it first` });
      }

      const vendorCode = value("vendorCode");
      let vendorId: string | undefined;
      if (vendorCode) {
        vendorId = vendorByCode.get(vendorCode.toLowerCase());
        if (!vendorId) errors.push({ row: rowNumber, column: "vendorCode", message: `Unknown vendor code "${vendorCode}"` });
      }

      const currency = value("currency") || "LKR";
      if (currency.length !== 3) errors.push({ row: rowNumber, column: "currency", message: "Currency must be a 3-letter code" });

      parsed.push({
        orgId: user.orgId,
        name,
        sku: value("sku") || null,
        brand: value("brand") || null,
        description: value("description") || null,
        categoryId: categoryId ?? null,
        vendorId: vendorId ?? null,
        unit: unitRaw as never,
        unitPrice: new Prisma.Decimal(unitPrice),
        currency: currency.toUpperCase(),
        taxRatePct: new Prisma.Decimal(taxRatePct),
        stockQty: new Prisma.Decimal(stockQty),
        reorderLevel: reorderLevel === null ? null : new Prisma.Decimal(reorderLevel),
      });
    }

    const dataRowCount = rows.length - 1;
    const badRows = new Set(errors.map((e) => e.row)).size;

    if (input.dryRun || errors.length > 0) {
      return { totalRows: dataRowCount, validRows: dataRowCount - badRows, imported: 0, errors, dryRun: true };
    }

    const result = await this.prisma.material.createMany({ data: parsed });
    await this.audit.log({ orgId: user.orgId, userId: user.sub, action: "CREATE", entityType: "Material", summary: `Imported ${result.count} materials from CSV` });

    return { totalRows: dataRowCount, validRows: dataRowCount, imported: result.count, errors: [], dryRun: false };
  }

  /** The header row the import screen offers as a downloadable template. */
  importTemplate(): string {
    return `${IMPORT_COLUMNS.join(",")}\nOPC Cement 50kg,CEM-001,Cement,VEN-0001,BAG,2350,LKR,15,120,50,Tokyo Super,Ordinary Portland Cement`;
  }
}

function numberOrError(raw: string, row: number, column: string, errors: ImportRowError[], fallback: number): number {
  if (raw === "") return fallback;
  const parsedValue = Number(raw.replace(/,/g, ""));
  if (Number.isNaN(parsedValue) || parsedValue < 0) {
    errors.push({ row, column, message: `"${raw}" is not a valid non-negative number` });
    return fallback;
  }
  return parsedValue;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}
