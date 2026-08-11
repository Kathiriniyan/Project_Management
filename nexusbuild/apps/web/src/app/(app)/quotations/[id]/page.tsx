"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trophy } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Tbody, Td, Th, Thead } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import { FormError } from "@/components/ui/form-error";
import { Money } from "@/components/ui/money";
import { Skeleton } from "@/components/ui/skeleton";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { formatDate } from "@/lib/forms";

interface QuotationDetail {
  id: string;
  code: string;
  title: string;
  status: string;
  quotedAt: string | null;
  validUntil: string | null;
  deliveryDays: number | null;
  subtotal: string;
  taxAmount: string;
  discountAmount: string;
  totalAmount: string;
  currency: string;
  paymentTerms: string | null;
  warrantyTerms: string | null;
  notes: string | null;
  rejectionReason: string | null;
  awardedAt: string | null;
  vendor: { id: string; code: string; companyName: string; email: string | null; rating: string | null };
  rfq: { id: string; code: string; title: string } | null;
  items: Array<{
    id: string;
    description: string;
    quantity: string;
    unit: string;
    unitPrice: string;
    taxRatePct: string;
    lineTotal: string;
    leadTimeDays: number | null;
    remarks: string | null;
  }>;
}

export default function QuotationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { data: quotation, loading, error, reload } = useResource<QuotationDetail>(`/quotations/${id}`);
  const { run, pending, error: actionError, api } = useMutation();
  const [rejecting, setRejecting] = useState(false);
  const [awarding, setAwarding] = useState(false);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (error || !quotation) {
    return (
      <div className="mx-auto max-w-2xl py-20 text-center">
        <FormError message={error ?? "Quotation not found"} />
        <Link href="/quotations" className="font-mono text-xs font-semibold uppercase text-brand-600 hover:underline">
          ← Back to quotations
        </Link>
      </div>
    );
  }

  const expired = quotation.validUntil !== null && new Date(quotation.validUntil) < new Date();
  const decidable = !["AWARDED", "REJECTED", "EXPIRED"].includes(quotation.status);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        title={quotation.vendor.companyName}
        subtitle={`${quotation.code} · ${quotation.title}${quotation.rfq ? ` · against ${quotation.rfq.code}` : ""}`}
        actions={
          decidable ? (
            <>
              <Button variant="secondary" onClick={() => run(() => api.post(`/quotations/${id}/shortlist`)).then(reload)} disabled={pending}>
                Shortlist
              </Button>
              <Button onClick={() => setAwarding(true)}>
                <Trophy size={14} /> Award
              </Button>
              <Button variant="ghost" onClick={() => setRejecting(true)}>
                Reject
              </Button>
            </>
          ) : null
        }
      />

      <FormError message={actionError} />

      <div className="flex flex-wrap items-center gap-3">
        <StatusChip status={quotation.status} />
        {expired && quotation.status !== "EXPIRED" && (
          <span className="font-sans text-sm text-status-rejected">Validity lapsed on {formatDate(quotation.validUntil)} — it can no longer be awarded.</span>
        )}
        <Link href={`/vendors/${quotation.vendor.id}`} className="font-mono text-xs uppercase text-brand-600 hover:underline">
          Vendor profile →
        </Link>
      </div>

      {quotation.rejectionReason && (
        <div role="alert" className="rounded-lg border border-status-rejected/30 bg-status-rejected/10 px-4 py-3 font-sans text-sm text-status-rejected">
          <strong>Rejected:</strong> {quotation.rejectionReason}
        </div>
      )}

      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>Quoted lines</CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <Table>
            <Thead>
              <tr>
                <Th>Description</Th>
                <Th className="text-right">Qty</Th>
                <Th className="text-right">Unit price</Th>
                <Th className="text-right">Tax</Th>
                <Th className="text-right">Lead</Th>
                <Th className="text-right">Line total</Th>
              </tr>
            </Thead>
            <Tbody>
              {quotation.items.map((item) => (
                <tr key={item.id}>
                  <Td>
                    <div className="font-semibold text-fg">{item.description}</div>
                    {item.remarks && <div className="text-xs text-fg-subtle">{item.remarks}</div>}
                  </Td>
                  <Td className="text-right font-mono text-xs">
                    {Number(item.quantity).toLocaleString()} {item.unit}
                  </Td>
                  <Td className="text-right">
                    <Money amount={item.unitPrice} currency={quotation.currency} />
                  </Td>
                  <Td className="text-right">{Number(item.taxRatePct)}%</Td>
                  <Td className="text-right">{item.leadTimeDays !== null ? `${item.leadTimeDays} d` : "—"}</Td>
                  <Td className="text-right font-semibold">
                    <Money amount={item.lineTotal} currency={quotation.currency} />
                  </Td>
                </tr>
              ))}
            </Tbody>
          </Table>
        </div>
        <CardContent className="flex justify-end">
          <dl className="w-64 space-y-1 font-sans text-sm">
            <Row label="Subtotal" value={quotation.subtotal} currency={quotation.currency} />
            <Row label="Tax" value={quotation.taxAmount} currency={quotation.currency} />
            <Row label="Discount" value={`-${quotation.discountAmount}`} currency={quotation.currency} />
            <div className="flex justify-between border-t border-border pt-1 font-mono text-base font-bold text-fg">
              <span>Total</span>
              <Money amount={quotation.totalAmount} currency={quotation.currency} />
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Commercial terms</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 font-sans text-sm">
            <Detail label="Quoted on" value={formatDate(quotation.quotedAt)} />
            <Detail label="Valid until" value={formatDate(quotation.validUntil)} />
            <Detail label="Delivery" value={quotation.deliveryDays ? `${quotation.deliveryDays} days` : "—"} />
            <Detail label="Payment terms" value={quotation.paymentTerms ?? "—"} />
            <Detail label="Warranty" value={quotation.warrantyTerms ?? "—"} />
            <Detail label="Awarded" value={formatDate(quotation.awardedAt)} />
          </dl>
          {quotation.notes && <p className="mt-4 rounded-lg bg-bg px-3 py-2 font-sans text-sm text-fg-muted">{quotation.notes}</p>}
        </CardContent>
      </Card>

      <Dialog
        open={awarding}
        onClose={() => setAwarding(false)}
        title="Award this quotation"
        description="Every other quotation on the same RFQ is rejected, the RFQ closes, a draft purchase order is created, and all invited vendors are emailed."
        width="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAwarding(false)}>
              Cancel
            </Button>
            <Button
              disabled={pending}
              onClick={async () => {
                const result = await run(() => api.post<{ purchaseOrder: { id: string } }>(`/quotations/${id}/award`));
                if (result) router.push(`/purchase-orders/${result.purchaseOrder.id}`);
              }}
            >
              {pending ? "Awarding…" : "Award and draft PO"}
            </Button>
          </>
        }
      >
        <FormError message={actionError} />
        <p className="font-sans text-sm text-fg-muted">
          Awarding to <strong>{quotation.vendor.companyName}</strong> for <Money amount={quotation.totalAmount} currency={quotation.currency} />.
        </p>
      </Dialog>

      <RejectDialog
        quotationId={id}
        open={rejecting}
        onClose={() => setRejecting(false)}
        onDone={() => {
          setRejecting(false);
          reload();
        }}
      />
    </div>
  );
}

function Row({ label, value, currency }: { label: string; value: string; currency: string }) {
  return (
    <div className="flex justify-between text-fg-muted">
      <dt>{label}</dt>
      <dd>
        <Money amount={value} currency={currency} />
      </dd>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">{label}</dt>
      <dd className="text-fg">{value}</dd>
    </div>
  );
}

function RejectDialog({ quotationId, open, onClose, onDone }: { quotationId: string; open: boolean; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = await run(() => api.post(`/quotations/${quotationId}/reject`, { reason: String(form.get("reason")) }));
    if (result) onDone();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Reject quotation"
      width="sm"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="reject-quotation" disabled={pending}>
            {pending ? "Saving…" : "Reject"}
          </Button>
        </>
      }
    >
      <form id="reject-quotation" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Reason">
          <Textarea name="reason" required placeholder="Price, lead time, technical non-compliance…" />
        </Field>
      </form>
    </Dialog>
  );
}
