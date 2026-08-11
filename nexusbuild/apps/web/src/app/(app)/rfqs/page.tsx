"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader, FilterBar } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import { useResource } from "@/lib/api/use-resource";
import { formatDate } from "@/lib/forms";
import { RFQ_STATUSES } from "@nexusbuild/contracts";

interface RfqRow {
  id: string;
  code: string;
  title: string;
  status: string;
  issuedAt: string | null;
  dueAt: string | null;
  project: { id: string; name: string; code: string };
  request: { id: string; code: string } | null;
  vendors: Array<{ vendorId: string; respondedAt: string | null; vendor: { companyName: string } }>;
  quotations: Array<{ id: string; totalAmount: string; status: string }>;
}

export default function RfqsPage() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");

  const query = new URLSearchParams({ page: String(page), limit: "20", ...(q ? { q } : {}), ...(status ? { status } : {}) });
  const { data, meta, loading, error } = useResource<RfqRow[]>(`/rfqs?${query}`);

  const columns: Column<RfqRow>[] = [
    { key: "code", label: "Code", render: (r) => <span className="font-mono text-xs text-fg-subtle">{r.code}</span> },
    {
      key: "title",
      label: "RFQ",
      render: (r) => (
        <div>
          <div className="font-semibold text-fg">{r.title}</div>
          <div className="text-xs text-fg-subtle">
            {r.project.code}
            {r.request ? ` · from ${r.request.code}` : ""}
          </div>
        </div>
      ),
    },
    {
      key: "vendors",
      label: "Responses",
      align: "right",
      render: (r) => (
        <span className="font-mono text-xs">
          {r.vendors.filter((v) => v.respondedAt).length} / {r.vendors.length}
        </span>
      ),
    },
    { key: "quotes", label: "Quotes", align: "right", render: (r) => r.quotations.length },
    { key: "issuedAt", label: "Issued", render: (r) => formatDate(r.issuedAt) },
    { key: "dueAt", label: "Due", render: (r) => formatDate(r.dueAt) },
    { key: "status", label: "Status", render: (r) => <StatusChip status={r.status} /> },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Requests for quotation"
        subtitle={meta ? `${meta.total} RFQ${meta.total === 1 ? "" : "s"}` : "Raise an RFQ from an approved material request"}
      />

      <FilterBar>
        <Field label="Search" className="min-w-[220px] flex-1">
          <Input
            placeholder="Title or code…"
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
            {RFQ_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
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
        rowKey={(r) => r.id}
        onRowClick={(r) => router.push(`/rfqs/${r.id}`)}
        emptyTitle="No RFQs yet"
        emptyHint={<span className="font-sans text-sm text-fg-subtle">Approve a material request, then raise an RFQ from its detail page.</span>}
        footer={<Pagination meta={meta} onPageChange={setPage} />}
      />
    </div>
  );
}
