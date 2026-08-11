"use client";

import { useState } from "react";
import { PageHeader, FilterBar } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select, Textarea } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { StatusChip } from "@/components/ui/status-chip";
import { FormError } from "@/components/ui/form-error";
import { Money } from "@/components/ui/money";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { formatDate, optional, optionalNumber } from "@/lib/forms";
import { EQUIPMENT_STATUSES } from "@nexusbuild/contracts";

interface Allocation {
  id: string;
  projectId: string;
  allocatedFrom: string;
  allocatedTo: string | null;
  returnedAt: string | null;
  hoursUsed: string | null;
  project: { id: string; name: string; code: string };
}

interface EquipmentRow {
  id: string;
  code: string;
  name: string;
  type: string;
  serialNo: string | null;
  status: string;
  hourlyRate: string | null;
  purchaseCost: string | null;
  nextServiceDate: string | null;
  allocations: Allocation[];
}

export default function EquipmentPage() {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [creating, setCreating] = useState(false);
  const [allocating, setAllocating] = useState<EquipmentRow | null>(null);
  const [returning, setReturning] = useState<{ allocationId: string; name: string } | null>(null);

  const query = new URLSearchParams({ page: String(page), limit: "20", ...(q ? { q } : {}), ...(status ? { status } : {}) });
  const { data, meta, loading, error, reload } = useResource<EquipmentRow[]>(`/equipment?${query}`);

  const columns: Column<EquipmentRow>[] = [
    { key: "code", label: "Code", render: (e) => <span className="font-mono text-xs text-fg-subtle">{e.code}</span> },
    {
      key: "name",
      label: "Equipment",
      render: (e) => (
        <div>
          <div className="font-semibold text-fg">{e.name}</div>
          <div className="text-xs text-fg-subtle">
            {e.type}
            {e.serialNo ? ` · ${e.serialNo}` : ""}
          </div>
        </div>
      ),
    },
    {
      key: "allocation",
      label: "Current site",
      render: (e) => {
        const open = e.allocations.find((a) => !a.returnedAt);
        return open ? <span className="font-sans text-sm">{open.project.code}</span> : <span className="text-fg-subtle">—</span>;
      },
    },
    { key: "hourlyRate", label: "Hourly rate", align: "right", render: (e) => (e.hourlyRate ? <Money amount={e.hourlyRate} /> : "—") },
    { key: "service", label: "Next service", render: (e) => formatDate(e.nextServiceDate) },
    { key: "status", label: "Status", render: (e) => <StatusChip status={e.status} /> },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (e) => {
        const open = e.allocations.find((a) => !a.returnedAt);
        if (open) {
          return (
            <Button variant="secondary" onClick={() => setReturning({ allocationId: open.id, name: e.name })}>
              Return
            </Button>
          );
        }
        if (e.status === "AVAILABLE") {
          return (
            <Button variant="secondary" onClick={() => setAllocating(e)}>
              Allocate
            </Button>
          );
        }
        return null;
      },
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Equipment"
        subtitle={meta ? `${meta.total} item${meta.total === 1 ? "" : "s"}` : undefined}
        actions={<Button onClick={() => setCreating(true)}>Add equipment</Button>}
      />

      <FilterBar>
        <Field label="Search" className="min-w-[220px] flex-1">
          <Input
            placeholder="Name, code, serial…"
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
            {EQUIPMENT_STATUSES.map((s) => (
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
        rowKey={(e) => e.id}
        emptyTitle="No equipment recorded"
        footer={<Pagination meta={meta} onPageChange={setPage} />}
      />

      <NewEquipmentDialog open={creating} onClose={() => setCreating(false)} onDone={() => { setCreating(false); reload(); }} />
      <AllocateDialog equipment={allocating} onClose={() => setAllocating(null)} onDone={() => { setAllocating(null); reload(); }} />
      <ReturnDialog target={returning} onClose={() => setReturning(null)} onDone={() => { setReturning(null); reload(); }} />
    </div>
  );
}

function NewEquipmentDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = await run(() =>
      api.post("/equipment", {
        name: String(form.get("name")),
        type: String(form.get("type")),
        serialNo: optional(form.get("serialNo")),
        purchaseDate: optional(form.get("purchaseDate")),
        purchaseCost: optionalNumber(form.get("purchaseCost")),
        hourlyRate: optionalNumber(form.get("hourlyRate")),
        nextServiceDate: optional(form.get("nextServiceDate")),
      }),
    );
    if (result) onDone();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add equipment"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="new-equipment" disabled={pending}>
            {pending ? "Saving…" : "Add equipment"}
          </Button>
        </>
      }
    >
      <form id="new-equipment" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Name">
          <Input name="name" required placeholder="Excavator 20T" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type">
            <Input name="type" required placeholder="Earthworks" />
          </Field>
          <Field label="Serial no.">
            <Input name="serialNo" />
          </Field>
          <Field label="Purchase date">
            <Input name="purchaseDate" type="date" />
          </Field>
          <Field label="Purchase cost">
            <Input name="purchaseCost" type="number" min="0" step="0.01" />
          </Field>
          <Field label="Hourly rate" hint="Used to book hire cost on return">
            <Input name="hourlyRate" type="number" min="0" step="0.01" />
          </Field>
          <Field label="Next service">
            <Input name="nextServiceDate" type="date" />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}

function AllocateDialog({ equipment, onClose, onDone }: { equipment: EquipmentRow | null; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();
  const { data: projects } = useResource<Array<{ id: string; name: string; code: string }>>("/projects?limit=100");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!equipment) return;
    const form = new FormData(event.currentTarget);
    const result = await run(() =>
      api.post(`/equipment/${equipment.id}/allocate`, {
        projectId: String(form.get("projectId")),
        allocatedFrom: String(form.get("allocatedFrom")),
        allocatedTo: optional(form.get("allocatedTo")),
        notes: optional(form.get("notes")),
      }),
    );
    if (result) onDone();
  }

  return (
    <Dialog
      open={equipment !== null}
      onClose={onClose}
      title={`Allocate ${equipment?.name ?? ""}`}
      description="One machine, one site at a time — it has to be returned before it can go elsewhere."
      width="sm"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="allocate-equipment" disabled={pending}>
            {pending ? "Saving…" : "Allocate"}
          </Button>
        </>
      }
    >
      <form id="allocate-equipment" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Project">
          <Select name="projectId" required defaultValue="">
            <option value="" disabled>
              Select a project…
            </option>
            {(projects ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.code} — {project.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="From">
          <Input name="allocatedFrom" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} />
        </Field>
        <Field label="Expected until">
          <Input name="allocatedTo" type="date" />
        </Field>
        <Field label="Notes">
          <Textarea name="notes" />
        </Field>
      </form>
    </Dialog>
  );
}

function ReturnDialog({ target, onClose, onDone }: { target: { allocationId: string; name: string } | null; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target) return;
    const form = new FormData(event.currentTarget);
    const result = await run(() =>
      api.post(`/equipment-allocations/${target.allocationId}/return`, {
        returnedAt: String(form.get("returnedAt")),
        hoursUsed: optionalNumber(form.get("hoursUsed")),
        notes: optional(form.get("notes")),
      }),
    );
    if (result) onDone();
  }

  return (
    <Dialog
      open={target !== null}
      onClose={onClose}
      title={`Return ${target?.name ?? ""}`}
      description="Recording hours books the hire cost against the project that used it."
      width="sm"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="return-equipment" disabled={pending}>
            {pending ? "Saving…" : "Return"}
          </Button>
        </>
      }
    >
      <form id="return-equipment" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Returned on">
          <Input name="returnedAt" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} />
        </Field>
        <Field label="Hours used">
          <Input name="hoursUsed" type="number" min="0" step="0.01" />
        </Field>
        <Field label="Notes">
          <Textarea name="notes" />
        </Field>
      </form>
    </Dialog>
  );
}
