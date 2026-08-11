"use client";

import { useState } from "react";
import { PageHeader, FilterBar } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { StatusChip } from "@/components/ui/status-chip";
import { FormError } from "@/components/ui/form-error";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { formatDate, optional } from "@/lib/forms";
import { INSPECTION_RESULTS } from "@nexusbuild/contracts";

interface InspectionItem {
  id: string;
  sequence: number;
  label: string;
  isChecked: boolean;
  result: string | null;
  remarks: string | null;
}

interface InspectionRow {
  id: string;
  code: string;
  title: string;
  type: string;
  scheduledAt: string | null;
  inspectedAt: string | null;
  result: string | null;
  remarks: string | null;
  phase: { id: string; name: string } | null;
  items: InspectionItem[];
  snags: Array<{ id: string; code: string; status: string }>;
}

export default function InspectionsPage() {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState("");
  const [conducting, setConducting] = useState<InspectionRow | null>(null);

  const query = new URLSearchParams({ page: String(page), limit: "20", ...(result ? { result } : {}) });
  const { data, meta, loading, error, reload } = useResource<InspectionRow[]>(`/inspections?${query}`);

  const columns: Column<InspectionRow>[] = [
    { key: "code", label: "Code", render: (i) => <span className="font-mono text-xs text-fg-subtle">{i.code}</span> },
    {
      key: "title",
      label: "Inspection",
      render: (i) => (
        <div>
          <div className="font-semibold text-fg">{i.title}</div>
          <div className="text-xs text-fg-subtle">
            {i.type}
            {i.phase ? ` · ${i.phase.name}` : ""}
          </div>
        </div>
      ),
    },
    { key: "checklist", label: "Checklist", align: "right", render: (i) => `${i.items.filter((item) => item.isChecked).length} / ${i.items.length}` },
    { key: "scheduledAt", label: "Scheduled", render: (i) => formatDate(i.scheduledAt) },
    { key: "inspectedAt", label: "Conducted", render: (i) => formatDate(i.inspectedAt) },
    { key: "snags", label: "Snags raised", align: "right", render: (i) => i.snags.length },
    { key: "result", label: "Result", render: (i) => (i.result ? <StatusChip status={i.result} /> : <StatusChip status="PENDING" />) },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (i) =>
        i.inspectedAt ? null : (
          <Button variant="secondary" onClick={() => setConducting(i)}>
            Conduct
          </Button>
        ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader title="Inspections" subtitle={meta ? `${meta.total} inspection${meta.total === 1 ? "" : "s"}` : "Checklists run against a phase or task"} />

      <FilterBar>
        <Field label="Result">
          <Select
            value={result}
            onChange={(e) => {
              setResult(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All results</option>
            {INSPECTION_RESULTS.map((r) => (
              <option key={r} value={r}>
                {r.replace(/_/g, " ")}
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
        rowKey={(i) => i.id}
        emptyTitle="No inspections scheduled"
        emptyHint={<span className="font-sans text-sm text-fg-subtle">Inspections are created from a project, against a phase or task.</span>}
        footer={<Pagination meta={meta} onPageChange={setPage} />}
      />

      <ConductDialog
        inspection={conducting}
        onClose={() => setConducting(null)}
        onDone={() => {
          setConducting(null);
          reload();
        }}
      />
    </div>
  );
}

interface LineResult {
  id: string;
  isChecked: boolean;
  result: string;
  remarks: string;
}

/**
 * Conducting an inspection records every checklist line. Any FAIL fails the
 * whole inspection and — unless switched off — raises a snag per failed line,
 * which is the hand-off that makes running this in the system worth the typing.
 */
function ConductDialog({ inspection, onClose, onDone }: { inspection: InspectionRow | null; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();
  const [lines, setLines] = useState<LineResult[]>([]);
  const [initialisedFor, setInitialisedFor] = useState<string | null>(null);

  // Seed the form the first time a given inspection is opened.
  if (inspection && initialisedFor !== inspection.id) {
    setInitialisedFor(inspection.id);
    setLines(inspection.items.map((item) => ({ id: item.id, isChecked: true, result: "PASS", remarks: "" })));
  }

  function updateLine(id: string, patch: Partial<LineResult>) {
    setLines((current) => current.map((line) => (line.id === id ? { ...line, ...patch } : line)));
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!inspection) return;
    const form = new FormData(event.currentTarget);
    const outcome = await run(() =>
      api.post(`/inspections/${inspection.id}/conduct`, {
        inspectedAt: optional(form.get("inspectedAt")),
        remarks: optional(form.get("remarks")),
        raiseSnagsForFailures: form.get("raiseSnags") === "on",
        items: lines.map((line) => ({ id: line.id, isChecked: line.isChecked, result: line.result, remarks: line.remarks.trim() || undefined })),
      }),
    );
    if (outcome) onDone();
  }

  const failures = lines.filter((line) => line.result === "FAIL").length;

  return (
    <Dialog
      open={inspection !== null}
      onClose={onClose}
      title={`Conduct ${inspection?.code ?? ""}`}
      description={inspection?.title}
      width="lg"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="conduct-inspection" disabled={pending}>
            {pending ? "Saving…" : "Record inspection"}
          </Button>
        </>
      }
    >
      <form id="conduct-inspection" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />

        <div className="grid grid-cols-2 gap-3">
          <Field label="Inspected on">
            <Input name="inspectedAt" type="date" defaultValue={new Date().toISOString().slice(0, 10)} />
          </Field>
        </div>

        <div className="space-y-2">
          {lines.length === 0 && <p className="font-sans text-sm text-fg-subtle">This inspection has no checklist lines.</p>}
          {(inspection?.items ?? []).map((item) => {
            const line = lines.find((l) => l.id === item.id);
            if (!line) return null;
            return (
              <div key={item.id} className="grid grid-cols-[auto_1fr_140px_1fr] items-center gap-3 rounded-lg border border-border bg-bg px-3 py-2">
                <input
                  type="checkbox"
                  checked={line.isChecked}
                  onChange={(e) => updateLine(item.id, { isChecked: e.target.checked })}
                  aria-label={`Checked: ${item.label}`}
                  className="rounded border-border"
                />
                <span className="font-sans text-sm text-fg">
                  <span className="mr-2 font-mono text-xs text-fg-subtle">{item.sequence}.</span>
                  {item.label}
                </span>
                <Select value={line.result} onChange={(e) => updateLine(item.id, { result: e.target.value })} aria-label={`Result for ${item.label}`}>
                  {INSPECTION_RESULTS.map((r) => (
                    <option key={r} value={r}>
                      {r.replace(/_/g, " ")}
                    </option>
                  ))}
                </Select>
                <Input value={line.remarks} onChange={(e) => updateLine(item.id, { remarks: e.target.value })} placeholder="Remarks" />
              </div>
            );
          })}
        </div>

        <Field label="Overall remarks">
          <Textarea name="remarks" />
        </Field>

        <label className="flex items-center gap-2 font-sans text-sm text-fg">
          <input type="checkbox" name="raiseSnags" defaultChecked className="rounded border-border" />
          Raise a snag for each failed line
          {failures > 0 && <span className="font-mono text-xs text-status-rejected">({failures} will be raised)</span>}
        </label>
      </form>
    </Dialog>
  );
}
