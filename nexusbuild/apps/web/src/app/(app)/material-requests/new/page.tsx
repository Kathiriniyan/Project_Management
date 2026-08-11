"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select, Textarea } from "@/components/ui/select";
import { FormError } from "@/components/ui/form-error";
import { Money } from "@/components/ui/money";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { optional } from "@/lib/forms";
import { MATERIAL_UNITS } from "@nexusbuild/contracts";

interface ProjectOption {
  id: string;
  name: string;
  code: string;
  currency: string;
}
interface PhaseOption {
  id: string;
  name: string;
}
interface MaterialOption {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  unitPrice: string;
}
interface SpecialItemOption {
  id: string;
  name: string;
  unit: string;
  estimatedCost: string | null;
  quantity: string;
}

interface LineDraft {
  key: string;
  source: "catalog" | "special";
  materialId: string;
  specialItemId: string;
  descriptionOverride: string;
  quantity: string;
  unit: string;
  estimatedUnitPrice: string;
  notes: string;
}

function emptyLine(): LineDraft {
  return {
    key: Math.random().toString(36).slice(2),
    source: "catalog",
    materialId: "",
    specialItemId: "",
    descriptionOverride: "",
    quantity: "1",
    unit: "PCS",
    estimatedUnitPrice: "0",
    notes: "",
  };
}

/**
 * The line-item builder (ticket 9.5). Each line resolves to a catalog material
 * *or* a project-specific special item — never both — which is the same
 * constraint the API enforces on the way in.
 */
export default function NewMaterialRequestPage() {
  const router = useRouter();
  const { run, pending, error, api } = useMutation();

  const [projectId, setProjectId] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([emptyLine()]);

  const { data: projects } = useResource<ProjectOption[]>("/projects?limit=100");
  const { data: phases } = useResource<PhaseOption[]>(projectId ? `/projects/${projectId}/phases` : null, [projectId]);
  const { data: materials } = useResource<MaterialOption[]>("/materials?limit=100");
  const { data: specialItems } = useResource<SpecialItemOption[]>(projectId ? `/projects/${projectId}/special-items` : null, [projectId]);

  const currency = projects?.find((p) => p.id === projectId)?.currency ?? "LKR";

  const estimatedTotal = useMemo(
    () => lines.reduce((sum, line) => sum + Number(line.quantity || 0) * Number(line.estimatedUnitPrice || 0), 0),
    [lines],
  );

  function updateLine(key: string, patch: Partial<LineDraft>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  /** Picking a catalog item carries its unit and current price onto the line. */
  function onPickMaterial(key: string, materialId: string) {
    const material = materials?.find((m) => m.id === materialId);
    updateLine(key, {
      materialId,
      specialItemId: "",
      ...(material ? { unit: material.unit, estimatedUnitPrice: material.unitPrice } : {}),
    });
  }

  function onPickSpecialItem(key: string, specialItemId: string) {
    const item = specialItems?.find((s) => s.id === specialItemId);
    const unitPrice = item?.estimatedCost && Number(item.quantity) > 0 ? String(Number(item.estimatedCost) / Number(item.quantity)) : "0";
    updateLine(key, {
      specialItemId,
      materialId: "",
      ...(item ? { unit: item.unit, quantity: item.quantity, estimatedUnitPrice: unitPrice } : {}),
    });
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);

    const payloadItems = lines
      .filter((line) => (line.source === "catalog" ? line.materialId : line.specialItemId))
      .map((line) => ({
        ...(line.source === "catalog" ? { materialId: line.materialId } : { specialItemId: line.specialItemId }),
        descriptionOverride: line.descriptionOverride.trim() || undefined,
        quantity: Number(line.quantity),
        unit: line.unit,
        estimatedUnitPrice: Number(line.estimatedUnitPrice),
        notes: line.notes.trim() || undefined,
      }));

    if (payloadItems.length === 0) {
      alert("Add at least one line with a material or special item selected.");
      return;
    }

    const payload = {
      title: String(form.get("title")),
      phaseId: optional(form.get("phaseId")),
      priority: String(form.get("priority")),
      requiredByDate: optional(form.get("requiredByDate")),
      deliveryLocation: optional(form.get("deliveryLocation")),
      justification: optional(form.get("justification")),
      currency,
      items: payloadItems,
    };

    const created = await run(() => api.post<{ id: string }>(`/projects/${projectId}/material-requests`, payload));
    if (created) router.push(`/material-requests/${created.id}`);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader
        title="New material request"
        subtitle="Saved as a draft — submit it separately to start the approval chain."
        actions={
          <Link href="/material-requests" className="font-mono text-xs font-semibold uppercase text-brand-600 hover:underline">
            ← Back
          </Link>
        }
      />

      <form onSubmit={onSubmit} className="space-y-5">
        <FormError message={error} />

        <Card>
          <CardHeader>
            <CardTitle>Request details</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            <Field label="Project" className="col-span-2">
              <Select value={projectId} onChange={(e) => setProjectId(e.target.value)} required>
                <option value="">Select a project…</option>
                {(projects ?? []).map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.code} — {project.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Title" className="col-span-2">
              <Input name="title" required placeholder="Rebar package — substructure" />
            </Field>
            <Field label="Phase">
              <Select name="phaseId" defaultValue="" disabled={!projectId}>
                <option value="">No specific phase</option>
                {(phases ?? []).map((phase) => (
                  <option key={phase.id} value={phase.id}>
                    {phase.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority">
              <Select name="priority" defaultValue="MEDIUM">
                {["LOW", "MEDIUM", "HIGH", "URGENT"].map((priority) => (
                  <option key={priority} value={priority}>
                    {priority}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Required by">
              <Input name="requiredByDate" type="date" />
            </Field>
            <Field label="Delivery location">
              <Input name="deliveryLocation" placeholder="Main site store" />
            </Field>
            <Field label="Justification" className="col-span-2">
              <Textarea name="justification" placeholder="Why is this needed, and what does it unblock?" />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle>Line items</CardTitle>
            <Button type="button" variant="secondary" onClick={() => setLines((c) => [...c, emptyLine()])}>
              <Plus size={14} /> Add line
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {lines.map((line, index) => (
              <div key={line.key} className="rounded-lg border border-border bg-bg p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold uppercase tracking-widest text-fg-muted">Line {index + 1}</span>
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines((c) => c.filter((l) => l.key !== line.key))}
                      aria-label={`Remove line ${index + 1}`}
                      className="rounded p-1 text-fg-muted transition-colors hover:bg-status-rejected/10 hover:text-status-rejected"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-3">
                  <Field label="Source">
                    <Select
                      value={line.source}
                      onChange={(e) => updateLine(line.key, { source: e.target.value as LineDraft["source"], materialId: "", specialItemId: "" })}
                    >
                      <option value="catalog">Catalog material</option>
                      <option value="special">Special item</option>
                    </Select>
                  </Field>

                  {line.source === "catalog" ? (
                    <Field label="Material" className="col-span-3">
                      <Select value={line.materialId} onChange={(e) => onPickMaterial(line.key, e.target.value)}>
                        <option value="">Select a material…</option>
                        {(materials ?? []).map((material) => (
                          <option key={material.id} value={material.id}>
                            {material.name}
                            {material.sku ? ` (${material.sku})` : ""}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  ) : (
                    <Field label="Special item" className="col-span-3">
                      <Select value={line.specialItemId} onChange={(e) => onPickSpecialItem(line.key, e.target.value)} disabled={!projectId}>
                        <option value="">{projectId ? "Select a special item…" : "Pick a project first"}</option>
                        {(specialItems ?? []).map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}

                  <Field label="Quantity">
                    <Input type="number" min="0.001" step="0.001" value={line.quantity} onChange={(e) => updateLine(line.key, { quantity: e.target.value })} />
                  </Field>
                  <Field label="Unit">
                    <Select value={line.unit} onChange={(e) => updateLine(line.key, { unit: e.target.value })}>
                      {MATERIAL_UNITS.map((unit) => (
                        <option key={unit} value={unit}>
                          {unit}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Est. unit price">
                    <Input type="number" min="0" step="0.01" value={line.estimatedUnitPrice} onChange={(e) => updateLine(line.key, { estimatedUnitPrice: e.target.value })} />
                  </Field>
                  <Field label="Line total">
                    <div className="px-1 py-2.5 font-mono text-sm font-bold text-fg">
                      <Money amount={Number(line.quantity || 0) * Number(line.estimatedUnitPrice || 0)} currency={currency} />
                    </div>
                  </Field>

                  <Field label="Description override" className="col-span-2">
                    <Input value={line.descriptionOverride} onChange={(e) => updateLine(line.key, { descriptionOverride: e.target.value })} placeholder="Optional" />
                  </Field>
                  <Field label="Notes" className="col-span-2">
                    <Input value={line.notes} onChange={(e) => updateLine(line.key, { notes: e.target.value })} placeholder="Optional" />
                  </Field>
                </div>
              </div>
            ))}

            <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
              <span className="font-mono text-xs uppercase tracking-widest text-fg-muted">Estimated total</span>
              <span className="font-mono text-xl font-bold text-fg">
                <Money amount={estimatedTotal} currency={currency} />
              </span>
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
          <Link href="/material-requests">
            <Button type="button" variant="secondary">
              Cancel
            </Button>
          </Link>
          <Button type="submit" disabled={pending || !projectId}>
            {pending ? "Saving…" : "Save draft"}
          </Button>
        </div>
      </form>
    </div>
  );
}
