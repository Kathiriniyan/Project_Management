"use client";

import { useState } from "react";
import { PageHeader, FilterBar } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { StatusChip } from "@/components/ui/status-chip";
import { FormError } from "@/components/ui/form-error";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { formatDate, optional } from "@/lib/forms";
import { SNAG_SEVERITIES, SNAG_STATUSES } from "@nexusbuild/contracts";

interface SnagRow {
  id: string;
  code: string;
  title: string;
  description: string | null;
  location: string | null;
  severity: string;
  status: string;
  dueDate: string | null;
  createdAt: string;
  project: { id: string; name: string; code: string };
  assignedTo: { id: string; firstName: string; lastName: string } | null;
  inspection: { id: string; code: string } | null;
}

/** Only these moves are legal from each status — mirrors SNAG_TRANSITIONS on the API. */
const NEXT_STATUSES: Record<string, string[]> = {
  OPEN: ["IN_PROGRESS", "RESOLVED"],
  IN_PROGRESS: ["RESOLVED", "OPEN"],
  RESOLVED: ["VERIFIED", "REOPENED"],
  VERIFIED: ["CLOSED", "REOPENED"],
  REOPENED: ["IN_PROGRESS", "RESOLVED"],
  CLOSED: [],
};

export default function SnagsPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [severity, setSeverity] = useState("");
  const [mine, setMine] = useState(false);
  const [changing, setChanging] = useState<SnagRow | null>(null);

  const query = new URLSearchParams({
    page: String(page),
    limit: "20",
    ...(status ? { status } : {}),
    ...(severity ? { severity } : {}),
    ...(mine ? { mine: "true" } : {}),
  });
  const { data, meta, loading, error, reload } = useResource<SnagRow[]>(`/snags?${query}`);

  const columns: Column<SnagRow>[] = [
    { key: "code", label: "Code", render: (s) => <span className="font-mono text-xs text-fg-subtle">{s.code}</span> },
    {
      key: "title",
      label: "Snag",
      render: (s) => (
        <div>
          <div className="font-semibold text-fg">{s.title}</div>
          <div className="text-xs text-fg-subtle">
            {s.project.code}
            {s.location ? ` · ${s.location}` : ""}
            {s.inspection ? ` · from ${s.inspection.code}` : ""}
          </div>
        </div>
      ),
    },
    { key: "severity", label: "Severity", render: (s) => <StatusChip status={s.severity} /> },
    {
      key: "assignedTo",
      label: "Assigned to",
      render: (s) => (s.assignedTo ? `${s.assignedTo.firstName} ${s.assignedTo.lastName}` : <span className="text-fg-subtle">Unassigned</span>),
    },
    {
      key: "dueDate",
      label: "Due",
      render: (s) => {
        const late = s.dueDate !== null && new Date(s.dueDate) < new Date() && !["VERIFIED", "CLOSED"].includes(s.status);
        return <span className={late ? "font-semibold text-status-rejected" : ""}>{formatDate(s.dueDate)}</span>;
      },
    },
    { key: "status", label: "Status", render: (s) => <StatusChip status={s.status} /> },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (s) =>
        (NEXT_STATUSES[s.status] ?? []).length > 0 ? (
          <Button variant="secondary" onClick={() => setChanging(s)}>
            Update
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader title="Snags" subtitle={meta ? `${meta.total} snag${meta.total === 1 ? "" : "s"}` : "Defects raised on site or from a failed inspection"} />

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
            {SNAG_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Severity">
          <Select
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All severities</option>
            {SNAG_SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {s}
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
          Assigned to me
        </label>
      </FilterBar>

      <DataTable
        columns={columns}
        rows={data ?? []}
        loading={loading}
        error={error}
        rowKey={(s) => s.id}
        emptyTitle="No snags match"
        emptyHint={<span className="font-sans text-sm text-fg-subtle">A failed inspection line raises one of these automatically.</span>}
        footer={<Pagination meta={meta} onPageChange={setPage} />}
      />

      <StatusDialog
        snag={changing}
        onClose={() => setChanging(null)}
        onDone={() => {
          setChanging(null);
          reload();
        }}
      />
    </div>
  );
}

function StatusDialog({ snag, onClose, onDone }: { snag: SnagRow | null; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();
  const options = snag ? (NEXT_STATUSES[snag.status] ?? []) : [];

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!snag) return;
    const form = new FormData(event.currentTarget);
    const result = await run(() => api.post(`/snags/${snag.id}/status`, { status: String(form.get("status")), note: optional(form.get("note")) }));
    if (result) onDone();
  }

  return (
    <Dialog
      open={snag !== null}
      onClose={onClose}
      title={`Update ${snag?.code ?? ""}`}
      description="A snag is only closed after someone other than the fixer has verified it."
      width="sm"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="snag-status" disabled={pending}>
            {pending ? "Saving…" : "Update"}
          </Button>
        </>
      }
    >
      <form id="snag-status" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="New status">
          <Select name="status" defaultValue={options[0]}>
            {options.map((option) => (
              <option key={option} value={option}>
                {option.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Note">
          <Textarea name="note" placeholder="What was done?" />
        </Field>
      </form>
    </Dialog>
  );
}
