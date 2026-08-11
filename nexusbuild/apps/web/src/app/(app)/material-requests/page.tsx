"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader, FilterBar } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/components/ui/select";
import { StatusChip, PriorityChip } from "@/components/ui/status-chip";
import { Money } from "@/components/ui/money";
import { useResource } from "@/lib/api/use-resource";
import { formatDate } from "@/lib/forms";
import { REQUEST_STATUSES } from "@nexusbuild/contracts";

export interface RequestRow {
  id: string;
  code: string;
  title: string;
  status: string;
  priority: string;
  requiredByDate: string | null;
  estimatedTotal: string;
  currency: string;
  createdAt: string;
  project: { id: string; name: string; code: string };
  phase: { id: string; name: string } | null;
  requestedBy: { id: string; firstName: string; lastName: string };
  _count: { items: number; rfqs: number };
}

export default function MaterialRequestsPage() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [mine, setMine] = useState(false);

  const query = new URLSearchParams({
    page: String(page),
    limit: "20",
    ...(q ? { q } : {}),
    ...(status ? { status } : {}),
    ...(mine ? { mine: "true" } : {}),
  });
  const { data, meta, loading, error } = useResource<RequestRow[]>(`/material-requests?${query}`);

  const columns: Column<RequestRow>[] = [
    { key: "code", label: "Code", render: (r) => <span className="font-mono text-xs text-fg-subtle">{r.code}</span> },
    {
      key: "title",
      label: "Request",
      render: (r) => (
        <div>
          <div className="font-semibold text-fg">{r.title}</div>
          <div className="text-xs text-fg-subtle">
            {r.project.code} · {r._count.items} line{r._count.items === 1 ? "" : "s"}
            {r.phase ? ` · ${r.phase.name}` : ""}
          </div>
        </div>
      ),
    },
    { key: "requestedBy", label: "Raised by", render: (r) => `${r.requestedBy.firstName} ${r.requestedBy.lastName}` },
    { key: "priority", label: "Priority", render: (r) => <PriorityChip priority={r.priority} /> },
    { key: "requiredBy", label: "Required by", render: (r) => formatDate(r.requiredByDate) },
    { key: "estimatedTotal", label: "Est. total", align: "right", render: (r) => <Money amount={r.estimatedTotal} currency={r.currency} /> },
    { key: "status", label: "Status", render: (r) => <StatusChip status={r.status} /> },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Material requests"
        subtitle={meta ? `${meta.total} request${meta.total === 1 ? "" : "s"}` : undefined}
        actions={
          <Link href="/material-requests/new">
            <Button>New request</Button>
          </Link>
        }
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
            {REQUEST_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex items-center gap-2 pb-2.5 font-sans text-sm text-fg">
          <input
            type="checkbox"
            checked={mine}
            onChange={(e) => {
              setMine(e.target.checked);
              setPage(1);
            }}
            className="rounded border-border"
          />
          Only mine
        </label>
      </FilterBar>

      <DataTable
        columns={columns}
        rows={data ?? []}
        loading={loading}
        error={error}
        rowKey={(r) => r.id}
        onRowClick={(r) => router.push(`/material-requests/${r.id}`)}
        emptyTitle="No requests match"
        emptyHint={
          <Link href="/material-requests/new" className="font-mono text-xs font-semibold uppercase text-brand-600 hover:underline">
            Raise a material request →
          </Link>
        }
        footer={<Pagination meta={meta} onPageChange={setPage} />}
      />
    </div>
  );
}
