"use client";

import { useState } from "react";
import { PageHeader, FilterBar } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import { useResource } from "@/lib/api/use-resource";
import { formatDate } from "@/lib/forms";

interface DocumentRow {
  id: string;
  name: string;
  folder: string;
  category: string | null;
  currentVersion: number;
  expiresAt: string | null;
  isConfidential: boolean;
  updatedAt: string;
  project: { id: string; name: string; code: string } | null;
  vendor: { id: string; companyName: string } | null;
  versions: Array<{ id: string; version: number; changeNote: string | null; createdAt: string }>;
}

interface FolderRow {
  folder: string;
  count: number;
}

export default function DocumentsPage() {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [folder, setFolder] = useState("");

  const query = new URLSearchParams({ page: String(page), limit: "25", ...(q ? { q } : {}), ...(folder ? { folder } : {}) });
  const { data, meta, loading, error } = useResource<DocumentRow[]>(`/documents?${query}`);
  const { data: folders } = useResource<FolderRow[]>("/documents/folders");

  const columns: Column<DocumentRow>[] = [
    {
      key: "name",
      label: "Document",
      render: (doc) => (
        <div>
          <div className="font-semibold text-fg">{doc.name}</div>
          <div className="text-xs text-fg-subtle">
            <span className="font-mono">{doc.folder}</span>
            {doc.category ? ` · ${doc.category}` : ""}
            {doc.project ? ` · ${doc.project.code}` : ""}
            {doc.vendor ? ` · ${doc.vendor.companyName}` : ""}
          </div>
        </div>
      ),
    },
    { key: "version", label: "Version", align: "right", render: (doc) => <span className="font-mono text-xs">v{doc.currentVersion}</span> },
    { key: "updated", label: "Updated", render: (doc) => formatDate(doc.updatedAt) },
    {
      key: "expiresAt",
      label: "Expires",
      render: (doc) => {
        if (!doc.expiresAt) return <span className="text-fg-subtle">—</span>;
        const days = Math.ceil((new Date(doc.expiresAt).getTime() - Date.now()) / 86_400_000);
        const soon = days <= 30;
        return (
          <span className={soon ? "font-semibold text-status-rejected" : ""}>
            {formatDate(doc.expiresAt)}
            {soon && days >= 0 && <span className="ml-1 font-mono text-[10px]">({days}d)</span>}
          </span>
        );
      },
    },
    { key: "confidential", label: "", render: (doc) => (doc.isConfidential ? <StatusChip status="BLOCKED" /> : null) },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <PageHeader
        title="Documents"
        subtitle={meta ? `${meta.total} document${meta.total === 1 ? "" : "s"}` : "Drawings, permits, contracts and certificates"}
      />

      <FilterBar>
        <Field label="Search" className="min-w-[220px] flex-1">
          <Input
            placeholder="Document name…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </Field>
        <Field label="Folder">
          <Select
            value={folder}
            onChange={(e) => {
              setFolder(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All folders</option>
            {(folders ?? []).map((row) => (
              <option key={row.folder} value={row.folder}>
                {row.folder} ({row.count})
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
        rowKey={(doc) => doc.id}
        emptyTitle="No documents"
        emptyHint={
          <span className="font-sans text-sm text-fg-subtle">
            Documents are versioned — uploading a replacement adds a version rather than overwriting the original.
          </span>
        }
        footer={<Pagination meta={meta} onPageChange={setPage} />}
      />
    </div>
  );
}
