"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader, FilterBar } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import { Money } from "@/components/ui/money";
import { useResource } from "@/lib/api/use-resource";
import { formatDate } from "@/lib/forms";
import { QUOTATION_STATUSES } from "@nexusbuild/contracts";

interface QuotationRow {
  id: string;
  code: string;
  title: string;
  status: string;
  quotedAt: string | null;
  validUntil: string | null;
  deliveryDays: number | null;
  totalAmount: string;
  currency: string;
  vendor: { id: string; code: string; companyName: string };
  rfq: { id: string; code: string; title: string } | null;
  items: Array<{ id: string }>;
}

export default function QuotationsPage() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");

  const query = new URLSearchParams({ page: String(page), limit: "20", ...(status ? { status } : {}) });
  const { data, meta, loading, error } = useResource<QuotationRow[]>(`/quotations?${query}`);

  const columns: Column<QuotationRow>[] = [
    { key: "code", label: "Code", render: (q) => <span className="font-mono text-xs text-fg-subtle">{q.code}</span> },
    {
      key: "vendor",
      label: "Vendor",
      render: (q) => (
        <div>
          <div className="font-semibold text-fg">{q.vendor.companyName}</div>
          <div className="text-xs text-fg-subtle">{q.title}</div>
        </div>
      ),
    },
    {
      key: "rfq",
      label: "RFQ",
      render: (q) =>
        q.rfq ? (
          <Link href={`/rfqs/${q.rfq.id}`} className="font-mono text-xs text-brand-600 hover:underline" onClick={(e) => e.stopPropagation()}>
            {q.rfq.code}
          </Link>
        ) : (
          <span className="text-fg-subtle">Unsolicited</span>
        ),
    },
    { key: "lines", label: "Lines", align: "right", render: (q) => q.items.length },
    { key: "lead", label: "Lead time", align: "right", render: (q) => (q.deliveryDays ? `${q.deliveryDays} d` : "—") },
    { key: "quotedAt", label: "Quoted", render: (q) => formatDate(q.quotedAt) },
    {
      key: "validUntil",
      label: "Valid to",
      render: (q) => {
        const expired = q.validUntil !== null && new Date(q.validUntil) < new Date();
        return <span className={expired ? "text-status-rejected" : ""}>{formatDate(q.validUntil)}</span>;
      },
    },
    { key: "total", label: "Total", align: "right", render: (q) => <Money amount={q.totalAmount} currency={q.currency} /> },
    { key: "status", label: "Status", render: (q) => <StatusChip status={q.status} /> },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Quotations"
        subtitle={meta ? `${meta.total} quotation${meta.total === 1 ? "" : "s"}` : undefined}
        actions={
          <Link href="/quotations/new">
            <Button>Record a quotation</Button>
          </Link>
        }
      />

      <FilterBar>
        <Field label="Status">
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {QUOTATION_STATUSES.map((s) => (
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
        rowKey={(q) => q.id}
        onRowClick={(q) => router.push(`/quotations/${q.id}`)}
        emptyTitle="No quotations recorded"
        emptyHint={<span className="font-sans text-sm text-fg-subtle">Quotes arrive by email — record them here against their RFQ.</span>}
        footer={<Pagination meta={meta} onPageChange={setPage} />}
      />
    </div>
  );
}
