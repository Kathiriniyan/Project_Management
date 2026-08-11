"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { PageHeader, FilterBar } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select, Textarea } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/form-error";
import { Money } from "@/components/ui/money";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { formatDateTime, optional } from "@/lib/forms";
import { MOVEMENT_TYPES } from "@nexusbuild/contracts";

interface ProjectOption {
  id: string;
  name: string;
  code: string;
}

interface InventoryRow {
  id: string;
  quantity: string;
  reservedQty: string;
  storeLocation: string | null;
  material: { id: string; name: string; sku: string | null; unit: string; unitPrice: string; currency: string; reorderLevel: string | null };
}

interface MovementRow {
  id: string;
  type: string;
  quantity: string;
  balanceAfter: string;
  referenceType: string | null;
  notes: string | null;
  createdAt: string;
  inventoryItem: { material: { id: string; name: string; unit: string } };
}

interface ReconcileRow {
  inventoryItemId: string;
  materialName: string;
  storedQuantity: string;
  computedQuantity: string;
  isConsistent: boolean;
}

export default function InventoryPage() {
  const [projectId, setProjectId] = useState("");
  const [movingStock, setMovingStock] = useState(false);

  const { data: projects } = useResource<ProjectOption[]>("/projects?limit=100");

  useEffect(() => {
    if (!projectId && projects && projects.length > 0) setProjectId(projects[0]!.id);
  }, [projects, projectId]);

  const { data: items, loading, error, reload } = useResource<InventoryRow[]>(projectId ? `/projects/${projectId}/inventory` : null, [projectId]);
  const { data: movements, reload: reloadMovements } = useResource<MovementRow[]>(
    projectId ? `/projects/${projectId}/inventory/movements?limit=50` : null,
    [projectId],
  );
  const { data: reconcile } = useResource<ReconcileRow[]>(projectId ? `/projects/${projectId}/inventory/reconcile` : null, [projectId]);

  const inconsistent = (reconcile ?? []).filter((row) => !row.isConsistent);

  const columns: Column<InventoryRow>[] = [
    { key: "sku", label: "SKU", render: (i) => <span className="font-mono text-xs text-fg-subtle">{i.material.sku ?? "—"}</span> },
    { key: "name", label: "Material", render: (i) => <span className="font-semibold text-fg">{i.material.name}</span> },
    { key: "store", label: "Store", render: (i) => i.storeLocation ?? "Main store" },
    {
      key: "quantity",
      label: "On hand",
      align: "right",
      render: (i) => {
        const low = i.material.reorderLevel !== null && Number(i.quantity) <= Number(i.material.reorderLevel);
        return (
          <span className={low ? "inline-flex items-center gap-1 font-semibold text-status-rejected" : "font-mono"}>
            {low && <AlertTriangle size={12} />}
            {Number(i.quantity).toLocaleString()} {i.material.unit}
          </span>
        );
      },
    },
    { key: "reserved", label: "Reserved", align: "right", render: (i) => Number(i.reservedQty).toLocaleString() },
    {
      key: "value",
      label: "Stock value",
      align: "right",
      render: (i) => <Money amount={Number(i.quantity) * Number(i.material.unitPrice)} currency={i.material.currency} />,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Inventory"
        subtitle="Project store balances, derived entirely from movements"
        actions={
          <Button onClick={() => setMovingStock(true)} disabled={!projectId}>
            Record movement
          </Button>
        }
      />

      <FilterBar>
        <Field label="Project" className="min-w-[280px]">
          <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            {(projects ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.code} — {project.name}
              </option>
            ))}
          </Select>
        </Field>
      </FilterBar>

      {inconsistent.length > 0 && (
        <div role="alert" className="rounded-lg border border-status-rejected/30 bg-status-rejected/10 px-4 py-3 font-sans text-sm text-status-rejected">
          <strong>{inconsistent.length} item(s) out of balance.</strong> The stored quantity does not match the sum of its movements —{" "}
          {inconsistent.map((row) => `${row.materialName} (${row.storedQuantity} vs ${row.computedQuantity})`).join(", ")}.
        </div>
      )}

      <DataTable
        columns={columns}
        rows={items ?? []}
        loading={loading}
        error={error}
        rowKey={(i) => i.id}
        emptyTitle="Nothing in this project's store"
        emptyHint={<span className="font-sans text-sm text-fg-subtle">Stock arrives automatically when goods are received against a purchase order.</span>}
      />

      <Card>
        <CardHeader>
          <CardTitle>Recent movements</CardTitle>
        </CardHeader>
        <CardContent>
          {(movements ?? []).length === 0 ? (
            <p className="font-sans text-sm text-fg-subtle">No movements recorded.</p>
          ) : (
            <ul className="divide-y divide-border">
              {(movements ?? []).map((movement) => (
                <li key={movement.id} className="flex items-center justify-between py-2">
                  <div>
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-fg-muted">{movement.type}</span>{" "}
                    <span className="font-sans text-sm text-fg">{movement.inventoryItem.material.name}</span>
                    <p className="font-sans text-xs text-fg-subtle">
                      {formatDateTime(movement.createdAt)}
                      {movement.referenceType ? ` · ${movement.referenceType}` : ""}
                      {movement.notes ? ` · ${movement.notes}` : ""}
                    </p>
                  </div>
                  <div className="text-right font-mono text-sm">
                    <div className={movement.type === "IN" || movement.type === "RETURN" ? "text-status-approved" : "text-status-rejected"}>
                      {movement.type === "IN" || movement.type === "RETURN" ? "+" : "−"}
                      {Number(movement.quantity).toLocaleString()} {movement.inventoryItem.material.unit}
                    </div>
                    <div className="text-xs text-fg-subtle">balance {Number(movement.balanceAfter).toLocaleString()}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <MovementDialog
        projectId={projectId}
        items={items ?? []}
        open={movingStock}
        onClose={() => setMovingStock(false)}
        onDone={() => {
          setMovingStock(false);
          reload();
          reloadMovements();
        }}
      />
    </div>
  );
}

function MovementDialog({
  projectId,
  items,
  open,
  onClose,
  onDone,
}: {
  projectId: string;
  items: InventoryRow[];
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { run, pending, error, api } = useMutation();
  const { data: materials } = useResource<Array<{ id: string; name: string; unit: string }>>("/materials?limit=100");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = await run(() =>
      api.post(`/projects/${projectId}/inventory/movements`, {
        materialId: String(form.get("materialId")),
        type: String(form.get("type")),
        quantity: Number(form.get("quantity")),
        storeLocation: optional(form.get("storeLocation")),
        notes: optional(form.get("notes")),
      }),
    );
    if (result) onDone();
  }

  // Materials already in the store come first — issuing something that isn't there is the common mistake.
  const inStock = new Set(items.map((i) => i.material.id));
  const options = [...(materials ?? [])].sort((a, b) => Number(inStock.has(b.id)) - Number(inStock.has(a.id)));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Record a stock movement"
      description="Issues, adjustments and wastage. Receipts against a purchase order post themselves."
      width="sm"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="stock-movement" disabled={pending}>
            {pending ? "Saving…" : "Record movement"}
          </Button>
        </>
      }
    >
      <form id="stock-movement" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Material">
          <Select name="materialId" required defaultValue="">
            <option value="" disabled>
              Select a material…
            </option>
            {options.map((material) => (
              <option key={material.id} value={material.id}>
                {material.name}
                {inStock.has(material.id) ? "" : " (not in store)"}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Movement type">
          <Select name="type" defaultValue="OUT">
            {MOVEMENT_TYPES.filter((type) => type !== "IN").map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Quantity">
          <Input name="quantity" type="number" min="0.001" step="0.001" required />
        </Field>
        <Field label="Store location">
          <Input name="storeLocation" defaultValue="Main store" />
        </Field>
        <Field label="Notes">
          <Textarea name="notes" placeholder="Issued to which work front, or why the adjustment?" />
        </Field>
      </form>
    </Dialog>
  );
}
