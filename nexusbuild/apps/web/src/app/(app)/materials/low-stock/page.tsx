"use client";

import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Money } from "@/components/ui/money";
import { useResource } from "@/lib/api/use-resource";

interface MaterialRow {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  unitPrice: string;
  currency: string;
  stockQty: string;
  reorderLevel: string | null;
  leadTimeDays: number | null;
  vendor: { id: string; companyName: string } | null;
}

export default function LowStockPage() {
  const { data, loading, error } = useResource<MaterialRow[]>("/materials/low-stock");

  const columns: Column<MaterialRow>[] = [
    { key: "sku", label: "SKU", render: (m) => <span className="font-mono text-xs text-fg-subtle">{m.sku ?? "—"}</span> },
    { key: "name", label: "Material", render: (m) => <span className="font-semibold text-fg">{m.name}</span> },
    { key: "stockQty", label: "In stock", align: "right", render: (m) => <span className="font-semibold text-status-rejected">{Number(m.stockQty).toLocaleString()}</span> },
    { key: "reorderLevel", label: "Reorder at", align: "right", render: (m) => (m.reorderLevel ? Number(m.reorderLevel).toLocaleString() : "—") },
    {
      key: "shortfall",
      label: "Shortfall",
      align: "right",
      render: (m) => (m.reorderLevel ? Math.max(0, Number(m.reorderLevel) - Number(m.stockQty)).toLocaleString() : "—"),
    },
    { key: "unit", label: "Unit", render: (m) => <span className="font-mono text-xs">{m.unit}</span> },
    { key: "leadTime", label: "Lead time", align: "right", render: (m) => (m.leadTimeDays ? `${m.leadTimeDays} d` : "—") },
    {
      key: "vendor",
      label: "Preferred vendor",
      render: (m) =>
        m.vendor ? (
          <Link href={`/vendors/${m.vendor.id}`} className="text-brand-600 hover:underline">
            {m.vendor.companyName}
          </Link>
        ) : (
          "—"
        ),
    },
    { key: "value", label: "Unit price", align: "right", render: (m) => <Money amount={m.unitPrice} currency={m.currency} /> },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Low stock"
        subtitle="Catalog items at or below their reorder level"
        actions={
          <Link href="/materials" className="font-mono text-xs font-semibold uppercase text-brand-600 hover:underline">
            ← Full catalog
          </Link>
        }
      />
      <DataTable
        columns={columns}
        rows={data ?? []}
        loading={loading}
        error={error}
        rowKey={(m) => m.id}
        emptyTitle="Nothing below reorder level"
        emptyHint={<span className="font-sans text-sm text-fg-subtle">Every catalog item with a reorder level set is above it.</span>}
      />
    </div>
  );
}
