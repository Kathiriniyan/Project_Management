"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { PageHeader, FilterBar } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select, Textarea } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/form-error";
import { Money } from "@/components/ui/money";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { optional, optionalNumber } from "@/lib/forms";
import { MATERIAL_UNITS } from "@nexusbuild/contracts";

interface MaterialRow {
  id: string;
  name: string;
  sku: string | null;
  brand: string | null;
  unit: string;
  unitPrice: string;
  currency: string;
  taxRatePct: string;
  stockQty: string;
  reorderLevel: string | null;
  isActive: boolean;
  category: { id: string; name: string } | null;
  vendor: { id: string; companyName: string; code: string } | null;
}

interface CategoryNode {
  id: string;
  name: string;
  parentId: string | null;
  _count: { materials: number };
  children: CategoryNode[];
}

export default function MaterialsPage() {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);

  const query = new URLSearchParams({ page: String(page), limit: "25", ...(q ? { q } : {}), ...(categoryId ? { categoryId } : {}) });
  const { data, meta, loading, error, reload } = useResource<MaterialRow[]>(`/materials?${query}`);
  const { data: categories, reload: reloadCategories } = useResource<CategoryNode[]>("/material-categories");

  const flatCategories = flatten(categories ?? []);

  const columns: Column<MaterialRow>[] = [
    { key: "sku", label: "SKU", render: (m) => <span className="font-mono text-xs text-fg-subtle">{m.sku ?? "—"}</span> },
    {
      key: "name",
      label: "Material",
      render: (m) => (
        <div>
          <div className="font-semibold text-fg">{m.name}</div>
          <div className="text-xs text-fg-subtle">{[m.brand, m.category?.name].filter(Boolean).join(" · ") || "Uncategorised"}</div>
        </div>
      ),
    },
    {
      key: "vendor",
      label: "Vendor",
      render: (m) =>
        m.vendor ? (
          <Link href={`/vendors/${m.vendor.id}`} className="text-brand-600 hover:underline" onClick={(e) => e.stopPropagation()}>
            {m.vendor.companyName}
          </Link>
        ) : (
          "—"
        ),
    },
    { key: "unit", label: "Unit", render: (m) => <span className="font-mono text-xs">{m.unit}</span> },
    { key: "unitPrice", label: "Unit price", align: "right", render: (m) => <Money amount={m.unitPrice} currency={m.currency} /> },
    {
      key: "stockQty",
      label: "Stock",
      align: "right",
      render: (m) => {
        const low = m.reorderLevel !== null && Number(m.stockQty) <= Number(m.reorderLevel);
        return (
          <span className={low ? "inline-flex items-center gap-1 font-semibold text-status-rejected" : ""}>
            {low && <AlertTriangle size={12} />}
            {Number(m.stockQty).toLocaleString()}
          </span>
        );
      },
    },
    { key: "reorder", label: "Reorder at", align: "right", render: (m) => (m.reorderLevel ? Number(m.reorderLevel).toLocaleString() : "—") },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Materials catalog"
        subtitle={meta ? `${meta.total} item${meta.total === 1 ? "" : "s"}` : undefined}
        actions={
          <>
            <Link href="/materials/low-stock">
              <Button variant="secondary">Low stock</Button>
            </Link>
            <Button variant="secondary" onClick={() => setImporting(true)}>
              Import CSV
            </Button>
            <Button onClick={() => setCreating(true)}>New material</Button>
          </>
        }
      />

      <FilterBar>
        <Field label="Search" className="min-w-[220px] flex-1">
          <Input
            placeholder="Name, SKU, brand…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </Field>
        <Field label="Category">
          <Select
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {flatCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.label} ({category._count.materials})
              </option>
            ))}
          </Select>
        </Field>
      </FilterBar>

      <DataTable
        columns={columns}
        rows={data ?? []}
        loading={loading}
        error={error}
        rowKey={(m) => m.id}
        emptyTitle="No materials match"
        emptyHint={<span className="font-sans text-sm text-fg-subtle">Add items manually, or import a CSV to populate the catalog in bulk.</span>}
        footer={<Pagination meta={meta} onPageChange={setPage} />}
      />

      <NewMaterialDialog
        open={creating}
        categories={flatCategories}
        onClose={() => setCreating(false)}
        onCreated={() => {
          setCreating(false);
          reload();
          reloadCategories();
        }}
      />
      <ImportDialog
        open={importing}
        onClose={() => setImporting(false)}
        onImported={() => {
          setImporting(false);
          reload();
        }}
      />
    </div>
  );
}

interface FlatCategory extends CategoryNode {
  label: string;
}

function flatten(nodes: CategoryNode[], depth = 0): FlatCategory[] {
  return nodes.flatMap((node) => [{ ...node, label: `${"— ".repeat(depth)}${node.name}` }, ...flatten(node.children ?? [], depth + 1)]);
}

function NewMaterialDialog({
  open,
  categories,
  onClose,
  onCreated,
}: {
  open: boolean;
  categories: FlatCategory[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const { run, pending, error, api } = useMutation();
  const { data: vendors } = useResource<Array<{ id: string; companyName: string; code: string }>>("/vendors?limit=100");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      name: String(form.get("name")),
      sku: optional(form.get("sku")),
      brand: optional(form.get("brand")),
      description: optional(form.get("description")),
      specification: optional(form.get("specification")),
      categoryId: optional(form.get("categoryId")),
      vendorId: optional(form.get("vendorId")),
      unit: String(form.get("unit")),
      unitPrice: Number(form.get("unitPrice") ?? 0),
      taxRatePct: Number(form.get("taxRatePct") ?? 0),
      stockQty: Number(form.get("stockQty") ?? 0),
      reorderLevel: optionalNumber(form.get("reorderLevel")),
      leadTimeDays: optionalNumber(form.get("leadTimeDays")),
    };
    const result = await run(() => api.post("/materials", payload));
    if (result) onCreated();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New material"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="new-material" disabled={pending}>
            {pending ? "Saving…" : "Create material"}
          </Button>
        </>
      }
    >
      <form id="new-material" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Name">
          <Input name="name" required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="SKU">
            <Input name="sku" />
          </Field>
          <Field label="Brand">
            <Input name="brand" />
          </Field>
          <Field label="Category">
            <Select name="categoryId" defaultValue="">
              <option value="">Uncategorised</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Preferred vendor">
            <Select name="vendorId" defaultValue="">
              <option value="">None</option>
              {(vendors ?? []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.companyName}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Unit">
            <Select name="unit" defaultValue="PCS">
              {MATERIAL_UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Unit price">
            <Input name="unitPrice" type="number" min="0" step="0.01" defaultValue="0" />
          </Field>
          <Field label="Tax rate %">
            <Input name="taxRatePct" type="number" min="0" max="100" step="0.01" defaultValue="15" />
          </Field>
          <Field label="Opening stock">
            <Input name="stockQty" type="number" min="0" step="0.001" defaultValue="0" />
          </Field>
          <Field label="Reorder level">
            <Input name="reorderLevel" type="number" min="0" step="0.001" />
          </Field>
          <Field label="Lead time (days)">
            <Input name="leadTimeDays" type="number" min="0" />
          </Field>
        </div>
        <Field label="Specification">
          <Textarea name="specification" />
        </Field>
      </form>
    </Dialog>
  );
}

interface ImportRowError {
  row: number;
  column: string;
  message: string;
}
interface ImportResult {
  totalRows: number;
  validRows: number;
  imported: number;
  errors: ImportRowError[];
  dryRun: boolean;
}

/**
 * Two-step import: the file is always validated first and the row-level error
 * report shown, so a 500-row upload is never committed half-broken.
 */
function ImportDialog({ open, onClose, onImported }: { open: boolean; onClose: () => void; onImported: () => void }) {
  const { run, pending, error, api } = useMutation();
  const [csv, setCsv] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);

  async function onPreview() {
    const outcome = await run(() => api.post<ImportResult>("/materials/import", { csv, dryRun: true }));
    if (outcome) setResult(outcome);
  }

  async function onCommit() {
    const outcome = await run(() => api.post<ImportResult>("/materials/import", { csv, dryRun: false }));
    if (outcome && outcome.imported > 0) {
      setResult(null);
      setCsv("");
      onImported();
    } else if (outcome) {
      setResult(outcome);
    }
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setCsv(await file.text());
    setResult(null);
  }

  const canCommit = result !== null && result.errors.length === 0 && result.validRows > 0;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Import materials from CSV"
      description="Required columns: name, unit. Optional: sku, category, vendorCode, unitPrice, currency, taxRatePct, stockQty, reorderLevel, brand, description."
      width="lg"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="button" variant="secondary" onClick={onPreview} disabled={pending || csv.trim() === ""}>
            {pending ? "Checking…" : "Validate"}
          </Button>
          <Button type="button" onClick={onCommit} disabled={pending || !canCommit}>
            {canCommit ? `Import ${result!.validRows} rows` : "Import"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <FormError message={error} />

        <Field label="CSV file">
          <input type="file" accept=".csv,text/csv" onChange={onFile} className="block w-full font-sans text-sm text-fg-muted" />
        </Field>

        <Field label="Or paste CSV">
          <Textarea
            rows={8}
            value={csv}
            onChange={(e) => {
              setCsv(e.target.value);
              setResult(null);
            }}
            placeholder={"name,unit,unitPrice,category\nOPC Cement 50kg,BAG,2350,Cement & Concrete"}
            className="font-mono text-xs"
          />
        </Field>

        {result && (
          <div className="rounded-lg border border-border bg-bg px-4 py-3">
            <p className="font-mono text-xs uppercase tracking-widest text-fg-muted">
              {result.totalRows} rows read · {result.validRows} valid · {result.errors.length} error{result.errors.length === 1 ? "" : "s"}
            </p>
            {result.errors.length > 0 ? (
              <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                {result.errors.map((err, index) => (
                  <li key={`${err.row}-${err.column}-${index}`} className="font-sans text-xs text-status-rejected">
                    Row {err.row}, <span className="font-mono">{err.column}</span>: {err.message}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 font-sans text-sm text-status-approved">Every row is valid — ready to import.</p>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
