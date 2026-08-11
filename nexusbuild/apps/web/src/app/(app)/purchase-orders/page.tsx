"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader, FilterBar } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import { Money } from "@/components/ui/money";
import { useResource } from "@/lib/api/use-resource";
import { formatDate } from "@/lib/forms";
import { PO_STATUSES } from "@nexusbuild/contracts";

interface PoRow {
  id: string;
  code: string;
  status: string;
  issuedAt: string | null;
  expectedDeliveryDate: string | null;
  totalAmount: string;
  currency: string;
  project: { id: string; name: string; code: string };
  vendor: { id: string; code: string; companyName: string };
  items: Array<{ id: string; quantity: string; receivedQty: string }>;
}

export default function PurchaseOrdersPage() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");

  const query = new URLSearchParams({ page: String(page), limit: "20", ...(q ? { q } : {}), ...(status ? { status } : {}) });
  const { data, meta, loading, error } = useResource<PoRow[]>(`/purchase-orders?${query}`);

  const columns: Column<PoRow>[] = [
    { key: "code", label: "PO", render: (po) => <span className="font-mono text-xs text-fg-subtle">{po.code}</span> },
    {
      key: "vendor",
      label: "Vendor",
      render: (po) => (
        <div>
          <div className="font-semibold text-fg">{po.vendor.companyName}</div>
          <div className="text-xs text-fg-subtle">{po.project.code}</div>
        </div>
      ),
    },
    { key: "issuedAt", label: "Issued", render: (po) => formatDate(po.issuedAt) },
    { key: "expected", label: "Expected", render: (po) => formatDate(po.expectedDeliveryDate) },
    {
      key: "received",
      label: "Received",
      align: "right",
      render: (po) => {
        const ordered = po.items.reduce((sum, i) => sum + Number(i.quantity), 0);
        const received = po.items.reduce((sum, i) => sum + Number(i.receivedQty), 0);
        const pct = ordered === 0 ? 0 : (received / ordered) * 100;
        return <span className="font-mono text-xs">{pct.toFixed(0)}%</span>;
      },
    },
    { key: "total", label: "Total", align: "right", render: (po) => <Money amount={po.totalAmount} currency={po.currency} /> },
    { key: "status", label: "Status", render: (po) => <StatusChip status={po.status} /> },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Purchase orders"
        subtitle={meta ? `${meta.total} order${meta.total === 1 ? "" : "s"}` : "Created by awarding a quotation"}
      />

      <FilterBar>
        <Field label="Search" className="min-w-[200px] flex-1">
          <Input
            placeholder="PO code…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </Field>
        <Field label="Status">
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {PO_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, " ")}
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
        rowKey={(po) => po.id}
        onRowClick={(po) => router.push(`/purchase-orders/${po.id}`)}
        emptyTitle="No purchase orders yet"
        emptyHint={<span className="font-sans text-sm text-fg-subtle">Award a quotation and a draft purchase order is created for you.</span>}
        footer={<Pagination meta={meta} onPageChange={setPage} />}
      />
    </div>
  );
}
