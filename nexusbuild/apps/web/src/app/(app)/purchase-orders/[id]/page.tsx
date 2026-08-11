"use client";

import { use, useState } from "react";
import Link from "next/link";
import { FileText, PackageCheck, Send } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Tbody, Td, Th, Thead } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import { FormError } from "@/components/ui/form-error";
import { Money } from "@/components/ui/money";
import { Skeleton } from "@/components/ui/skeleton";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { formatDate, optional } from "@/lib/forms";

interface PoItem {
  id: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  taxRatePct: string;
  lineTotal: string;
  receivedQty: string;
  material: { id: string; name: string; sku: string | null } | null;
}

interface PoDetail {
  id: string;
  code: string;
  status: string;
  issuedAt: string | null;
  expectedDeliveryDate: string | null;
  deliveryAddress: string | null;
  paymentTerms: string | null;
  notes: string | null;
  subtotal: string;
  taxAmount: string;
  totalAmount: string;
  currency: string;
  project: { id: string; name: string; code: string };
  vendor: { id: string; code: string; companyName: string; email: string | null };
  quotation: { id: string; code: string } | null;
  items: PoItem[];
  receipts: Array<{
    id: string;
    code: string;
    status: string;
    receivedAt: string;
    deliveryNoteNo: string | null;
    vehicleNo: string | null;
    remarks: string | null;
    items: Array<{ id: string; poItemId: string; receivedQty: string; acceptedQty: string; rejectedQty: string; rejectionReason: string | null }>;
  }>;
}

export default function PurchaseOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: po, loading, error, reload } = useResource<PoDetail>(`/purchase-orders/${id}`);
  const { run, pending, error: actionError, api } = useMutation();
  const [receiving, setReceiving] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (error || !po) {
    return (
      <div className="mx-auto max-w-2xl py-20 text-center">
        <FormError message={error ?? "Purchase order not found"} />
        <Link href="/purchase-orders" className="font-mono text-xs font-semibold uppercase text-brand-600 hover:underline">
          ← Back to purchase orders
        </Link>
      </div>
    );
  }

  const canIssue = po.status === "DRAFT";
  const canAcknowledge = po.status === "ISSUED";
  const canReceive = ["ISSUED", "ACKNOWLEDGED", "PARTIALLY_RECEIVED"].includes(po.status);
  const canClose = ["PARTIALLY_RECEIVED", "RECEIVED"].includes(po.status);
  const canCancel = !["CANCELLED", "CLOSED", "RECEIVED"].includes(po.status);

  async function act(path: string) {
    const result = await run(() => api.post(`/purchase-orders/${id}/${path}`));
    if (result) reload();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader
        title={`Purchase order ${po.code}`}
        subtitle={`${po.vendor.companyName} · ${po.project.code} — ${po.project.name}${po.quotation ? ` · from ${po.quotation.code}` : ""}`}
        actions={
          <>
            <a href={`/api/bff/purchase-orders/${id}/document`} target="_blank" rel="noreferrer">
              <Button variant="secondary">
                <FileText size={14} /> Print / PDF
              </Button>
            </a>
            {canIssue && (
              <Button onClick={() => act("issue")} disabled={pending}>
                <Send size={14} /> {pending ? "Issuing…" : "Issue to vendor"}
              </Button>
            )}
            {canAcknowledge && (
              <Button variant="secondary" onClick={() => act("acknowledge")} disabled={pending}>
                Mark acknowledged
              </Button>
            )}
            {canReceive && (
              <Button onClick={() => setReceiving(true)}>
                <PackageCheck size={14} /> Record delivery
              </Button>
            )}
            {canClose && (
              <Button variant="secondary" onClick={() => act("close")} disabled={pending}>
                Close
              </Button>
            )}
            {canCancel && (
              <Button variant="ghost" onClick={() => setCancelling(true)}>
                Cancel
              </Button>
            )}
          </>
        }
      />

      <FormError message={actionError} />

      <div className="flex flex-wrap items-center gap-3">
        <StatusChip status={po.status} />
        <span className="font-sans text-sm text-fg-muted">
          Issued {formatDate(po.issuedAt)} · expected {formatDate(po.expectedDeliveryDate)}
        </span>
      </div>

      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>Ordered lines</CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <Table>
            <Thead>
              <tr>
                <Th>Description</Th>
                <Th className="text-right">Ordered</Th>
                <Th className="text-right">Received</Th>
                <Th className="text-right">Outstanding</Th>
                <Th className="text-right">Unit price</Th>
                <Th className="text-right">Line total</Th>
              </tr>
            </Thead>
            <Tbody>
              {po.items.map((item) => {
                const outstanding = Number(item.quantity) - Number(item.receivedQty);
                return (
                  <tr key={item.id}>
                    <Td>
                      <div className="font-semibold text-fg">{item.description}</div>
                      {item.material?.sku && <div className="text-xs text-fg-subtle">{item.material.sku}</div>}
                    </Td>
                    <Td className="text-right font-mono text-xs">
                      {Number(item.quantity).toLocaleString()} {item.unit}
                    </Td>
                    <Td className="text-right font-mono text-xs">{Number(item.receivedQty).toLocaleString()}</Td>
                    <Td className={`text-right font-mono text-xs ${outstanding > 0 ? "text-status-pending" : "text-status-approved"}`}>
                      {outstanding.toLocaleString()}
                    </Td>
                    <Td className="text-right">
                      <Money amount={item.unitPrice} currency={po.currency} />
                    </Td>
                    <Td className="text-right font-semibold">
                      <Money amount={item.lineTotal} currency={po.currency} />
                    </Td>
                  </tr>
                );
              })}
            </Tbody>
          </Table>
        </div>
        <CardContent className="flex justify-end">
          <dl className="w-64 space-y-1 font-sans text-sm">
            <div className="flex justify-between text-fg-muted">
              <dt>Subtotal</dt>
              <dd>
                <Money amount={po.subtotal} currency={po.currency} />
              </dd>
            </div>
            <div className="flex justify-between text-fg-muted">
              <dt>Tax</dt>
              <dd>
                <Money amount={po.taxAmount} currency={po.currency} />
              </dd>
            </div>
            <div className="flex justify-between border-t border-border pt-1 font-mono text-base font-bold text-fg">
              <span>Total</span>
              <Money amount={po.totalAmount} currency={po.currency} />
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Goods receipts</CardTitle>
        </CardHeader>
        <CardContent>
          {po.receipts.length === 0 ? (
            <p className="font-sans text-sm text-fg-subtle">Nothing received yet. Partial deliveries are recorded as separate receipts.</p>
          ) : (
            <ul className="divide-y divide-border">
              {po.receipts.map((receipt) => (
                <li key={receipt.id} className="py-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-fg-subtle">{receipt.code}</span>
                    <StatusChip status={receipt.status} />
                    <span className="font-sans text-sm text-fg-muted">{formatDate(receipt.receivedAt)}</span>
                  </div>
                  <p className="font-sans text-xs text-fg-subtle">
                    {[receipt.deliveryNoteNo && `DN ${receipt.deliveryNoteNo}`, receipt.vehicleNo, receipt.remarks].filter(Boolean).join(" · ") || "No delivery note recorded"}
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {receipt.items.map((line) => {
                      const poItem = po.items.find((i) => i.id === line.poItemId);
                      return (
                        <li key={line.id} className="font-sans text-xs text-fg-muted">
                          {poItem?.description ?? "Line"} — received {Number(line.receivedQty).toLocaleString()}, accepted{" "}
                          {Number(line.acceptedQty).toLocaleString()}
                          {Number(line.rejectedQty) > 0 && (
                            <span className="text-status-rejected">
                              , rejected {Number(line.rejectedQty).toLocaleString()}
                              {line.rejectionReason ? ` (${line.rejectionReason})` : ""}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <ReceiveDialog
        po={po}
        open={receiving}
        onClose={() => setReceiving(false)}
        onDone={() => {
          setReceiving(false);
          reload();
        }}
      />

      <CancelDialog
        poId={id}
        open={cancelling}
        onClose={() => setCancelling(false)}
        onDone={() => {
          setCancelling(false);
          reload();
        }}
      />
    </div>
  );
}

interface ReceiptLine {
  poItemId: string;
  receivedQty: string;
  acceptedQty: string;
  rejectedQty: string;
  rejectionReason: string;
}

/**
 * The goods-receipt dialog (ticket 10.6). Accepted quantities flow into the
 * project store; rejected quantities do not, and stay outstanding on the PO.
 */
function ReceiveDialog({ po, open, onClose, onDone }: { po: PoDetail; open: boolean; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();
  const outstandingItems = po.items.filter((item) => Number(item.quantity) - Number(item.receivedQty) > 0);

  const [lines, setLines] = useState<ReceiptLine[]>(() =>
    outstandingItems.map((item) => {
      const outstanding = String(Number(item.quantity) - Number(item.receivedQty));
      return { poItemId: item.id, receivedQty: outstanding, acceptedQty: outstanding, rejectedQty: "0", rejectionReason: "" };
    }),
  );

  function updateLine(poItemId: string, patch: Partial<ReceiptLine>) {
    setLines((current) =>
      current.map((line) => {
        if (line.poItemId !== poItemId) return line;
        const next = { ...line, ...patch };
        // Accepted + rejected must equal received — the API rejects anything else.
        if (patch.receivedQty !== undefined || patch.rejectedQty !== undefined) {
          next.acceptedQty = String(Math.max(0, Number(next.receivedQty || 0) - Number(next.rejectedQty || 0)));
        }
        return next;
      }),
    );
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);

    const payload = {
      receivedAt: String(form.get("receivedAt")),
      deliveryNoteNo: optional(form.get("deliveryNoteNo")),
      vehicleNo: optional(form.get("vehicleNo")),
      remarks: optional(form.get("remarks")),
      storeLocation: optional(form.get("storeLocation")),
      items: lines
        .filter((line) => Number(line.receivedQty) > 0)
        .map((line) => ({
          poItemId: line.poItemId,
          receivedQty: Number(line.receivedQty),
          acceptedQty: Number(line.acceptedQty),
          rejectedQty: Number(line.rejectedQty || 0),
          rejectionReason: line.rejectionReason.trim() || undefined,
        })),
    };

    const result = await run(() => api.post(`/purchase-orders/${po.id}/receipts`, payload));
    if (result) onDone();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Record a delivery"
      description="Only what actually turned up — partial deliveries are normal, and the PO status follows the running totals."
      width="lg"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="receive-goods" disabled={pending || outstandingItems.length === 0}>
            {pending ? "Saving…" : "Record receipt"}
          </Button>
        </>
      }
    >
      <form id="receive-goods" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />

        <div className="grid grid-cols-2 gap-3">
          <Field label="Received on">
            <Input name="receivedAt" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} />
          </Field>
          <Field label="Store location">
            <Input name="storeLocation" defaultValue="Main store" />
          </Field>
          <Field label="Delivery note no.">
            <Input name="deliveryNoteNo" />
          </Field>
          <Field label="Vehicle no.">
            <Input name="vehicleNo" />
          </Field>
        </div>

        {outstandingItems.length === 0 ? (
          <p className="font-sans text-sm text-fg-subtle">Everything on this order has already been received.</p>
        ) : (
          <div className="space-y-3">
            {outstandingItems.map((item) => {
              const line = lines.find((l) => l.poItemId === item.id)!;
              const outstanding = Number(item.quantity) - Number(item.receivedQty);
              return (
                <div key={item.id} className="rounded-lg border border-border bg-bg p-3">
                  <div className="mb-2 flex items-baseline justify-between">
                    <span className="font-sans text-sm font-semibold text-fg">{item.description}</span>
                    <span className="font-mono text-xs text-fg-subtle">
                      {outstanding.toLocaleString()} {item.unit} outstanding
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    <Field label="Received">
                      <Input
                        type="number"
                        min="0"
                        max={outstanding}
                        step="0.001"
                        value={line.receivedQty}
                        onChange={(e) => updateLine(item.id, { receivedQty: e.target.value })}
                      />
                    </Field>
                    <Field label="Rejected">
                      <Input
                        type="number"
                        min="0"
                        max={line.receivedQty}
                        step="0.001"
                        value={line.rejectedQty}
                        onChange={(e) => updateLine(item.id, { rejectedQty: e.target.value })}
                      />
                    </Field>
                    <Field label="Accepted">
                      <Input value={line.acceptedQty} readOnly className="bg-bg" />
                    </Field>
                    <Field label="Rejection reason">
                      <Input
                        value={line.rejectionReason}
                        onChange={(e) => updateLine(item.id, { rejectionReason: e.target.value })}
                        disabled={Number(line.rejectedQty) === 0}
                        placeholder={Number(line.rejectedQty) === 0 ? "—" : "Damaged, wrong grade…"}
                      />
                    </Field>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <Field label="Remarks">
          <Textarea name="remarks" />
        </Field>
      </form>
    </Dialog>
  );
}

function CancelDialog({ poId, open, onClose, onDone }: { poId: string; open: boolean; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = await run(() => api.post(`/purchase-orders/${poId}/cancel`, { reason: String(form.get("reason")) }));
    if (result) onDone();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Cancel purchase order"
      description="The committed cost booked against the project is reversed."
      width="sm"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Keep order
          </Button>
          <Button type="submit" form="cancel-po" disabled={pending}>
            {pending ? "Cancelling…" : "Cancel order"}
          </Button>
        </>
      }
    >
      <form id="cancel-po" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Reason">
          <Textarea name="reason" required />
        </Field>
      </form>
    </Dialog>
  );
}
