"use client";

import { use, useState } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select, Textarea } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/form-error";
import { Money } from "@/components/ui/money";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { formatDate, optional, optionalNumber } from "@/lib/forms";
import { MATERIAL_UNITS } from "@nexusbuild/contracts";

interface SpecialItemRow {
  id: string;
  name: string;
  description: string;
  specification: string | null;
  unit: string;
  quantity: string;
  estimatedCost: string | null;
  requiredByDate: string | null;
  isCustomFabrication: boolean;
  promotedMaterialId: string | null;
  phase: { id: string; name: string } | null;
  _count: { requestItems: number };
}

/**
 * Project-specific items — the "we need this one thing, only for this job"
 * case the shared catalog deliberately doesn't cover.
 */
export default function ProjectSpecialItemsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, loading, error, reload } = useResource<SpecialItemRow[]>(`/projects/${id}/special-items`);
  const [creating, setCreating] = useState(false);
  const [promoting, setPromoting] = useState<SpecialItemRow | null>(null);

  const columns: Column<SpecialItemRow>[] = [
    {
      key: "name",
      label: "Item",
      render: (item) => (
        <div>
          <div className="font-semibold text-fg">{item.name}</div>
          <div className="text-xs text-fg-subtle">
            {item.phase ? `${item.phase.name} · ` : ""}
            {item.isCustomFabrication ? "Custom fabrication" : "Project-specific"}
            {item.promotedMaterialId ? " · promoted to catalog" : ""}
          </div>
        </div>
      ),
    },
    {
      key: "quantity",
      label: "Quantity",
      align: "right",
      render: (item) => (
        <span className="font-mono text-xs">
          {Number(item.quantity).toLocaleString()} {item.unit}
        </span>
      ),
    },
    { key: "estimatedCost", label: "Est. cost", align: "right", render: (item) => (item.estimatedCost ? <Money amount={item.estimatedCost} /> : "—") },
    { key: "requiredBy", label: "Required by", render: (item) => formatDate(item.requiredByDate) },
    { key: "usage", label: "On requests", align: "right", render: (item) => item._count.requestItems },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (item) =>
        item.promotedMaterialId ? null : (
          <Button variant="secondary" onClick={() => setPromoting(item)}>
            Promote
          </Button>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Special items"
        subtitle="Non-catalog products needed for this project only"
        actions={<Button onClick={() => setCreating(true)}>New special item</Button>}
      />

      <Card>
        <CardContent className="font-sans text-sm text-fg-muted">
          A special item goes through the same RFQ → quotation → purchase order path as a catalog material, but never enters the shared catalog
          unless someone promotes it.
        </CardContent>
      </Card>

      <DataTable
        columns={columns}
        rows={data ?? []}
        loading={loading}
        error={error}
        rowKey={(item) => item.id}
        emptyTitle="No special items on this project"
        emptyHint={<span className="font-sans text-sm text-fg-subtle">Add one for anything fabricated or specified specifically for this job.</span>}
      />

      <NewSpecialItemDialog
        projectId={id}
        open={creating}
        onClose={() => setCreating(false)}
        onDone={() => {
          setCreating(false);
          reload();
        }}
      />
      <PromoteDialog
        item={promoting}
        onClose={() => setPromoting(null)}
        onDone={() => {
          setPromoting(null);
          reload();
        }}
      />
    </div>
  );
}

function NewSpecialItemDialog({ projectId, open, onClose, onDone }: { projectId: string; open: boolean; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();
  const { data: phases } = useResource<Array<{ id: string; name: string }>>(`/projects/${projectId}/phases`);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = await run(() =>
      api.post(`/projects/${projectId}/special-items`, {
        name: String(form.get("name")),
        description: String(form.get("description")),
        specification: optional(form.get("specification")),
        phaseId: optional(form.get("phaseId")),
        unit: String(form.get("unit")),
        quantity: Number(form.get("quantity")),
        estimatedCost: optionalNumber(form.get("estimatedCost")),
        requiredByDate: optional(form.get("requiredByDate")),
        justification: optional(form.get("justification")),
        isCustomFabrication: form.get("isCustomFabrication") === "on",
      }),
    );
    if (result) onDone();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New special item"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="new-special-item" disabled={pending}>
            {pending ? "Saving…" : "Create item"}
          </Button>
        </>
      }
    >
      <form id="new-special-item" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Name">
          <Input name="name" required placeholder="Custom Curtain Wall System — Atrium" />
        </Field>
        <Field label="Description">
          <Textarea name="description" required />
        </Field>
        <Field label="Specification">
          <Textarea name="specification" placeholder="Materials, finishes, tolerances, referenced drawings…" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Phase">
            <Select name="phaseId" defaultValue="">
              <option value="">No specific phase</option>
              {(phases ?? []).map((phase) => (
                <option key={phase.id} value={phase.id}>
                  {phase.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Unit">
            <Select name="unit" defaultValue="LUMP_SUM">
              {MATERIAL_UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Quantity">
            <Input name="quantity" type="number" min="0.001" step="0.001" required defaultValue="1" />
          </Field>
          <Field label="Estimated cost">
            <Input name="estimatedCost" type="number" min="0" step="0.01" />
          </Field>
          <Field label="Required by">
            <Input name="requiredByDate" type="date" />
          </Field>
        </div>
        <Field label="Justification">
          <Textarea name="justification" placeholder="Why can't a catalog item do this job?" />
        </Field>
        <label className="flex items-center gap-2 font-sans text-sm text-fg">
          <input type="checkbox" name="isCustomFabrication" className="rounded border-border" />
          Custom fabrication (made to order)
        </label>
      </form>
    </Dialog>
  );
}

function PromoteDialog({ item, onClose, onDone }: { item: SpecialItemRow | null; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();
  const { data: categories } = useResource<Array<{ id: string; name: string }>>("/material-categories");
  const { data: vendors } = useResource<Array<{ id: string; companyName: string }>>("/vendors?limit=100");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item) return;
    const form = new FormData(event.currentTarget);
    const result = await run(() =>
      api.post(`/special-items/${item.id}/promote`, {
        categoryId: optional(form.get("categoryId")),
        vendorId: optional(form.get("vendorId")),
        unitPrice: Number(form.get("unitPrice") ?? 0),
        sku: optional(form.get("sku")),
      }),
    );
    if (result) onDone();
  }

  return (
    <Dialog
      open={item !== null}
      onClose={onClose}
      title={`Promote "${item?.name ?? ""}" to the catalog`}
      description="Copies this item into the shared catalog so other projects can order it. The original stays linked, so it can't be promoted twice."
      width="sm"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="promote-item" disabled={pending}>
            {pending ? "Promoting…" : "Promote to catalog"}
          </Button>
        </>
      }
    >
      <form id="promote-item" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Category">
          <Select name="categoryId" defaultValue="">
            <option value="">Uncategorised</option>
            {(categories ?? []).map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Preferred vendor">
          <Select name="vendorId" defaultValue="">
            <option value="">None</option>
            {(vendors ?? []).map((vendor) => (
              <option key={vendor.id} value={vendor.id}>
                {vendor.companyName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Catalog unit price">
          <Input
            name="unitPrice"
            type="number"
            min="0"
            step="0.01"
            defaultValue={item?.estimatedCost && Number(item.quantity) > 0 ? (Number(item.estimatedCost) / Number(item.quantity)).toFixed(2) : "0"}
          />
        </Field>
        <Field label="SKU">
          <Input name="sku" />
        </Field>
      </form>
    </Dialog>
  );
}
