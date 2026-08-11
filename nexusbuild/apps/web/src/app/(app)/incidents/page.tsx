"use client";

import { useState } from "react";
import { PageHeader, FilterBar } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { StatusChip } from "@/components/ui/status-chip";
import { FormError } from "@/components/ui/form-error";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { formatDate, optional } from "@/lib/forms";
import { INCIDENT_SEVERITIES } from "@nexusbuild/contracts";

interface IncidentRow {
  id: string;
  code: string;
  occurredAt: string;
  location: string | null;
  severity: string;
  description: string;
  immediateAction: string | null;
  rootCause: string | null;
  correctiveAction: string | null;
  closedAt: string | null;
  project: { id: string; name: string; code: string };
}

export default function IncidentsPage() {
  const [page, setPage] = useState(1);
  const [severity, setSeverity] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [investigating, setInvestigating] = useState<IncidentRow | null>(null);

  const query = new URLSearchParams({
    page: String(page),
    limit: "20",
    ...(severity ? { severity } : {}),
    ...(openOnly ? { open: "true" } : {}),
  });
  const { data, meta, loading, error, reload } = useResource<IncidentRow[]>(`/incidents?${query}`);

  const columns: Column<IncidentRow>[] = [
    { key: "code", label: "Code", render: (i) => <span className="font-mono text-xs text-fg-subtle">{i.code}</span> },
    { key: "occurredAt", label: "Occurred", render: (i) => formatDate(i.occurredAt) },
    {
      key: "description",
      label: "Incident",
      render: (i) => (
        <div>
          <div className="font-semibold text-fg">{i.description.slice(0, 90)}{i.description.length > 90 ? "…" : ""}</div>
          <div className="text-xs text-fg-subtle">
            {i.project.code}
            {i.location ? ` · ${i.location}` : ""}
          </div>
        </div>
      ),
    },
    { key: "severity", label: "Severity", render: (i) => <StatusChip status={i.severity} /> },
    {
      key: "investigation",
      label: "Investigation",
      render: (i) => (i.rootCause ? <span className="text-xs text-fg-muted">Root cause recorded</span> : <span className="text-xs text-status-pending">Outstanding</span>),
    },
    { key: "status", label: "Status", render: (i) => <StatusChip status={i.closedAt ? "CLOSED" : "OPEN"} /> },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (i) =>
        i.closedAt ? null : (
          <Button variant="secondary" onClick={() => setInvestigating(i)}>
            Investigate
          </Button>
        ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader title="Safety incidents" subtitle={meta ? `${meta.total} incident${meta.total === 1 ? "" : "s"}` : undefined} />

      <Card>
        <CardContent className="font-sans text-sm text-fg-muted">
          Anything above a near miss notifies the project managers and every admin the moment it is reported. Incidents are raised from the
          project they happened on.
        </CardContent>
      </Card>

      <FilterBar>
        <Field label="Severity">
          <Select
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All severities</option>
            {INCIDENT_SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex items-center gap-2 pb-2.5 font-sans text-sm text-fg">
          <input
            type="checkbox"
            checked={openOnly}
            onChange={(e) => {
              setOpenOnly(e.target.checked);
              setPage(1);
            }}
            className="rounded border-border"
          />
          Open only
        </label>
      </FilterBar>

      <DataTable
        columns={columns}
        rows={data ?? []}
        loading={loading}
        error={error}
        rowKey={(i) => i.id}
        emptyTitle="No incidents recorded"
        emptyHint={<span className="font-sans text-sm text-status-approved">A clean record — long may it last.</span>}
        footer={<Pagination meta={meta} onPageChange={setPage} />}
      />

      <InvestigateDialog
        incident={investigating}
        onClose={() => setInvestigating(null)}
        onDone={() => {
          setInvestigating(null);
          reload();
        }}
      />
    </div>
  );
}

function InvestigateDialog({ incident, onClose, onDone }: { incident: IncidentRow | null; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!incident) return;
    const form = new FormData(event.currentTarget);
    const result = await run(() =>
      api.patch(`/incidents/${incident.id}`, {
        immediateAction: optional(form.get("immediateAction")),
        rootCause: optional(form.get("rootCause")),
        correctiveAction: optional(form.get("correctiveAction")),
        close: form.get("close") === "on",
      }),
    );
    if (result) onDone();
  }

  return (
    <Dialog
      open={incident !== null}
      onClose={onClose}
      title={`Investigation — ${incident?.code ?? ""}`}
      description={incident?.description}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="investigate" disabled={pending}>
            {pending ? "Saving…" : "Save investigation"}
          </Button>
        </>
      }
    >
      <form id="investigate" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Immediate action taken">
          <Textarea name="immediateAction" defaultValue={incident?.immediateAction ?? ""} />
        </Field>
        <Field label="Root cause">
          <Textarea name="rootCause" defaultValue={incident?.rootCause ?? ""} placeholder="Why did this happen, not who did it." />
        </Field>
        <Field label="Corrective action">
          <Textarea name="correctiveAction" defaultValue={incident?.correctiveAction ?? ""} placeholder="What changes so it doesn't recur?" />
        </Field>
        <label className="flex items-center gap-2 font-sans text-sm text-fg">
          <input type="checkbox" name="close" className="rounded border-border" />
          Close this incident
        </label>
      </form>
    </Dialog>
  );
}
