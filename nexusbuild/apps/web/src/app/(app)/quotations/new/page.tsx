"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select, Textarea } from "@/components/ui/select";
import { FormError } from "@/components/ui/form-error";
import { Money } from "@/components/ui/money";
import { Skeleton } from "@/components/ui/skeleton";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { optional } from "@/lib/forms";
import { MATERIAL_UNITS } from "@nexusbuild/contracts";

interface RfqOption {
  id: string;
  code: string;
  title: string;
  status: string;
  projectId: string;
  vendors: Array<{ vendorId: string; vendor: { id: string; companyName: string } }>;
  request: {
    currency: string;
    items: Array<{
      quantity: string;
      unit: string;
      descriptionOverride: string | null;
      material: { id: string; name: string } | null;
      specialItem: { id: string; name: string } | null;
    }>;
  } | null;
}

interface LineDraft {
  key: string;
  materialId: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  taxRatePct: string;
  leadTimeDays: string;
  remarks: string;
}

function emptyLine(): LineDraft {
  return { key: Math.random().toString(36).slice(2), materialId: "", description: "", quantity: "1", unit: "PCS", unitPrice: "0", taxRatePct: "15", leadTimeDays: "", remarks: "" };
}

export default function NewQuotationPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <NewQuotationForm />
    </Suspense>
  );
}

function NewQuotationForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { run, pending, error, api } = useMutation();

  const [rfqId, setRfqId] = useState(searchParams.get("rfqId") ?? "");
  const [vendorId, setVendorId] = useState("");
  const [discount, setDiscount] = useState("0");
  const [lines, setLines] = useState<LineDraft[]>([emptyLine()]);

  const { data: rfqs } = useResource<RfqOption[]>("/rfqs?limit=100");
  const selectedRfq = rfqs?.find((r) => r.id === rfqId) ?? null;
  const currency = selectedRfq?.request?.currency ?? "LKR";

  /**
   * Pre-fill the lines from the RFQ's own schedule — the vendor is quoting
   * against those items, so typing them again is both slow and a source of
   * mismatched descriptions in the comparison matrix.
   */
  useEffect(() => {
    if (!selectedRfq?.request) return;
    setLines(
      selectedRfq.request.items.map((item) => ({
        key: Math.random().toString(36).slice(2),
        materialId: item.material?.id ?? "",
        description: item.descriptionOverride ?? item.material?.name ?? item.specialItem?.name ?? "",
        quantity: item.quantity,
        unit: item.unit,
        unitPrice: "0",
        taxRatePct: "15",
        leadTimeDays: "",
        remarks: "",
      })),
    );
  }, [selectedRfq]);

  const totals = useMemo(() => {
    const subtotal = lines.reduce((sum, l) => sum + Number(l.quantity || 0) * Number(l.unitPrice || 0), 0);
    const tax = lines.reduce((sum, l) => sum + Number(l.quantity || 0) * Number(l.unitPrice || 0) * (Number(l.taxRatePct || 0) / 100), 0);
    return { subtotal, tax, total: subtotal + tax - Number(discount || 0) };
  }, [lines, discount]);

  function updateLine(key: string, patch: Partial<LineDraft>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);

    const payload = {
      rfqId: rfqId || undefined,
      projectId: rfqId ? undefined : optional(form.get("projectId")),
      vendorId,
      title: String(form.get("title")),
      quotedAt: optional(form.get("quotedAt")),
      validUntil: optional(form.get("validUntil")),
      deliveryDays: form.get("deliveryDays") ? Number(form.get("deliveryDays")) : undefined,
      discountAmount: Number(discount || 0),
      currency,
      paymentTerms: optional(form.get("paymentTerms")),
      warrantyTerms: optional(form.get("warrantyTerms")),
      notes: optional(form.get("notes")),
      items: lines
        .filter((line) => line.description.trim() !== "")
        .map((line) => ({
          materialId: line.materialId || undefined,
          description: line.description,
          quantity: Number(line.quantity),
          unit: line.unit,
          unitPrice: Number(line.unitPrice),
          taxRatePct: Number(line.taxRatePct),
          leadTimeDays: line.leadTimeDays ? Number(line.leadTimeDays) : undefined,
          remarks: line.remarks.trim() || undefined,
        })),
    };

    const created = await run(() => api.post<{ id: string }>("/quotations", payload));
    if (created) router.push(`/quotations/${created.id}`);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader
        title="Record a quotation"
        subtitle="Quotes arrive by email or fax — procurement records them on the vendor's behalf."
        actions={
          <Link href="/quotations" className="font-mono text-xs font-semibold uppercase text-brand-600 hover:underline">
            ← Back
          </Link>
        }
      />

      <form onSubmit={onSubmit} className="space-y-5">
        <FormError message={error} />

        <Card>
          <CardHeader>
            <CardTitle>Quotation header</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            <Field label="Against RFQ" className="col-span-2">
              <Select
                value={rfqId}
                onChange={(e) => {
                  setRfqId(e.target.value);
                  setVendorId("");
                }}
              >
                <option value="">Unsolicited (no RFQ)</option>
                {(rfqs ?? []).map((rfq) => (
                  <option key={rfq.id} value={rfq.id}>
                    {rfq.code} — {rfq.title}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Vendor" className="col-span-2">
              <Select value={vendorId} onChange={(e) => setVendorId(e.target.value)} required disabled={!selectedRfq}>
                <option value="">{selectedRfq ? "Select an invited vendor…" : "Pick an RFQ first"}</option>
                {(selectedRfq?.vendors ?? []).map((invite) => (
                  <option key={invite.vendorId} value={invite.vendorId}>
                    {invite.vendor.companyName}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Title" className="col-span-2">
              <Input name="title" required defaultValue={selectedRfq ? `Quotation for ${selectedRfq.code}` : ""} />
            </Field>
            <Field label="Quoted on">
              <Input name="quotedAt" type="date" defaultValue={new Date().toISOString().slice(0, 10)} />
            </Field>
            <Field label="Valid until">
              <Input name="validUntil" type="date" />
            </Field>
            <Field label="Delivery (days)">
              <Input name="deliveryDays" type="number" min="0" />
            </Field>
            <Field label="Discount">
              <Input type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </Field>
            <Field label="Payment terms">
              <Input name="paymentTerms" placeholder="30 days net" />
            </Field>
            <Field label="Warranty terms">
              <Input name="warrantyTerms" placeholder="12 months" />
            </Field>
            <Field label="Notes" className="col-span-2">
              <Textarea name="notes" />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle>Quoted lines</CardTitle>
            <Button type="button" variant="secondary" onClick={() => setLines((c) => [...c, emptyLine()])}>
              <Plus size={14} /> Add line
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {lines.map((line, index) => (
              <div key={line.key} className="grid grid-cols-6 gap-2 rounded-lg border border-border bg-bg p-3">
                <Field label="Description" className="col-span-6">
                  <div className="flex gap-2">
                    <Input value={line.description} onChange={(e) => updateLine(line.key, { description: e.target.value })} placeholder="As quoted by the vendor" />
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLines((c) => c.filter((l) => l.key !== line.key))}
                        aria-label={`Remove line ${index + 1}`}
                        className="rounded p-2 text-fg-muted transition-colors hover:bg-status-rejected/10 hover:text-status-rejected"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </Field>
                <Field label="Qty">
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
                <Field label="Unit price">
                  <Input type="number" min="0" step="0.01" value={line.unitPrice} onChange={(e) => updateLine(line.key, { unitPrice: e.target.value })} />
                </Field>
                <Field label="Tax %">
                  <Input type="number" min="0" max="100" step="0.01" value={line.taxRatePct} onChange={(e) => updateLine(line.key, { taxRatePct: e.target.value })} />
                </Field>
                <Field label="Lead (d)">
                  <Input type="number" min="0" value={line.leadTimeDays} onChange={(e) => updateLine(line.key, { leadTimeDays: e.target.value })} />
                </Field>
                <Field label="Line total">
                  <div className="px-1 py-2.5 font-mono text-sm font-bold text-fg">
                    <Money amount={Number(line.quantity || 0) * Number(line.unitPrice || 0)} currency={currency} />
                  </div>
                </Field>
              </div>
            ))}

            <dl className="ml-auto w-64 space-y-1 border-t border-border pt-3 font-sans text-sm">
              <TotalRow label="Subtotal" value={totals.subtotal} currency={currency} />
              <TotalRow label="Tax" value={totals.tax} currency={currency} />
              <TotalRow label="Discount" value={-Number(discount || 0)} currency={currency} />
              <div className="flex justify-between border-t border-border pt-1 font-mono text-base font-bold text-fg">
                <span>Total</span>
                <Money amount={totals.total} currency={currency} />
              </div>
            </dl>
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
          <Link href="/quotations">
            <Button type="button" variant="secondary">
              Cancel
            </Button>
          </Link>
          <Button type="submit" disabled={pending || !vendorId}>
            {pending ? "Saving…" : "Record quotation"}
          </Button>
        </div>
      </form>
    </div>
  );
}

function TotalRow({ label, value, currency }: { label: string; value: number; currency: string }) {
  return (
    <div className="flex justify-between text-fg-muted">
      <dt>{label}</dt>
      <dd>
        <Money amount={value} currency={currency} />
      </dd>
    </div>
  );
}
