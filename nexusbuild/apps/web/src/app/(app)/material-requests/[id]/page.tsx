"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Tbody, Td, Th, Thead } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { StatusChip, PriorityChip } from "@/components/ui/status-chip";
import { FormError } from "@/components/ui/form-error";
import { Money } from "@/components/ui/money";
import { Skeleton } from "@/components/ui/skeleton";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { formatDate, formatDateTime, optional } from "@/lib/forms";

interface RequestDetail {
  id: string;
  code: string;
  title: string;
  status: string;
  priority: string;
  requiredByDate: string | null;
  deliveryLocation: string | null;
  justification: string | null;
  estimatedTotal: string;
  currency: string;
  submittedAt: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  requestedById: string;
  project: { id: string; name: string; code: string };
  phase: { id: string; name: string } | null;
  requestedBy: { id: string; firstName: string; lastName: string };
  items: Array<{
    id: string;
    quantity: string;
    unit: string;
    estimatedUnitPrice: string;
    estimatedTotal: string;
    descriptionOverride: string | null;
    notes: string | null;
    material: { id: string; name: string; sku: string | null } | null;
    specialItem: { id: string; name: string } | null;
  }>;
  approvals: Array<{
    id: string;
    step: number;
    status: string;
    comment: string | null;
    decidedAt: string | null;
    thresholdAmount: string | null;
    approver: { id: string; firstName: string; lastName: string } | null;
  }>;
}

interface VendorOption {
  id: string;
  companyName: string;
  code: string;
  status: string;
}

export default function MaterialRequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { data: request, loading, error, reload } = useResource<RequestDetail>(`/material-requests/${id}`);
  const { run, pending, error: actionError, api } = useMutation();

  const [decision, setDecision] = useState<"approve" | "reject" | null>(null);
  const [raisingRfq, setRaisingRfq] = useState(false);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (error || !request) {
    return (
      <div className="mx-auto max-w-2xl py-20 text-center">
        <FormError message={error ?? "Request not found"} />
        <Link href="/material-requests" className="font-mono text-xs font-semibold uppercase text-brand-600 hover:underline">
          ← Back to requests
        </Link>
      </div>
    );
  }

  async function onSubmitForApproval() {
    const result = await run(() => api.post(`/material-requests/${id}/submit`));
    if (result) reload();
  }

  async function onCancel() {
    const result = await run(() => api.post(`/material-requests/${id}/cancel`));
    if (result) reload();
  }

  const canSubmit = request.status === "DRAFT";
  const canDecide = request.status === "PENDING_APPROVAL";
  const canRaiseRfq = request.status === "APPROVED";
  const canCancel = !["DELIVERED", "REJECTED", "CANCELLED"].includes(request.status);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader
        title={request.title}
        subtitle={`${request.code} · ${request.project.code} — ${request.project.name}${request.phase ? ` · ${request.phase.name}` : ""}`}
        actions={
          <>
            {canSubmit && (
              <Button onClick={onSubmitForApproval} disabled={pending}>
                {pending ? "Submitting…" : "Submit for approval"}
              </Button>
            )}
            {canDecide && (
              <>
                <Button onClick={() => setDecision("approve")}>
                  <Check size={14} /> Approve
                </Button>
                <Button variant="secondary" onClick={() => setDecision("reject")}>
                  <X size={14} /> Reject
                </Button>
              </>
            )}
            {canRaiseRfq && <Button onClick={() => setRaisingRfq(true)}>Raise RFQ</Button>}
            {canCancel && (
              <Button variant="ghost" onClick={onCancel} disabled={pending}>
                Cancel request
              </Button>
            )}
          </>
        }
      />

      <FormError message={actionError} />

      <div className="flex flex-wrap items-center gap-3">
        <StatusChip status={request.status} />
        <PriorityChip priority={request.priority} />
        <span className="font-sans text-sm text-fg-muted">
          Raised by {request.requestedBy.firstName} {request.requestedBy.lastName} on {formatDate(request.createdAt)}
        </span>
      </div>

      {request.rejectionReason && (
        <div role="alert" className="rounded-lg border border-status-rejected/30 bg-status-rejected/10 px-4 py-3 font-sans text-sm text-status-rejected">
          <strong>Rejected:</strong> {request.rejectionReason}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Line items</CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <Table>
              <Thead>
                <tr>
                  <Th>Item</Th>
                  <Th className="text-right">Qty</Th>
                  <Th className="text-right">Est. unit</Th>
                  <Th className="text-right">Est. total</Th>
                </tr>
              </Thead>
              <Tbody>
                {request.items.map((item) => (
                  <tr key={item.id}>
                    <Td>
                      <div className="font-semibold text-fg">{item.descriptionOverride ?? item.material?.name ?? item.specialItem?.name ?? "Item"}</div>
                      <div className="text-xs text-fg-subtle">
                        {item.material?.sku ?? (item.specialItem ? "Special item" : "")}
                        {item.notes ? ` · ${item.notes}` : ""}
                      </div>
                    </Td>
                    <Td className="text-right font-mono">
                      {Number(item.quantity).toLocaleString()} {item.unit}
                    </Td>
                    <Td className="text-right">
                      <Money amount={item.estimatedUnitPrice} currency={request.currency} />
                    </Td>
                    <Td className="text-right font-semibold">
                      <Money amount={item.estimatedTotal} currency={request.currency} />
                    </Td>
                  </tr>
                ))}
                <tr className="bg-bg">
                  <Td colSpan={3} className="text-right font-mono text-xs uppercase tracking-widest text-fg-muted">
                    Estimated total
                  </Td>
                  <Td className="text-right font-mono text-base font-bold">
                    <Money amount={request.estimatedTotal} currency={request.currency} />
                  </Td>
                </tr>
              </Tbody>
            </Table>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Approval chain</CardTitle>
            </CardHeader>
            <CardContent>
              {request.approvals.length === 0 ? (
                <p className="font-sans text-sm text-fg-subtle">
                  {request.status === "DRAFT" ? "The chain is materialised when the request is submitted." : "No approval steps applied."}
                </p>
              ) : (
                <ol className="space-y-3">
                  {request.approvals.map((approval) => (
                    <li key={approval.id} className="border-l-2 border-border pl-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">Step {approval.step}</span>
                        <StatusChip status={approval.status} />
                      </div>
                      {approval.approver && (
                        <p className="font-sans text-sm text-fg">
                          {approval.approver.firstName} {approval.approver.lastName}
                        </p>
                      )}
                      {approval.decidedAt && <p className="font-sans text-xs text-fg-subtle">{formatDateTime(approval.decidedAt)}</p>}
                      {approval.comment && <p className="mt-1 font-sans text-xs text-fg-muted">“{approval.comment}”</p>}
                      {approval.thresholdAmount && Number(approval.thresholdAmount) > 0 && (
                        <p className="font-sans text-[11px] text-fg-subtle">
                          Triggered above <Money amount={approval.thresholdAmount} currency={request.currency} />
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="space-y-2 font-sans text-sm">
                <Row label="Required by" value={formatDate(request.requiredByDate)} />
                <Row label="Delivery to" value={request.deliveryLocation ?? "—"} />
                <Row label="Submitted" value={formatDate(request.submittedAt)} />
                <Row label="Approved" value={formatDate(request.approvedAt)} />
              </dl>
              {request.justification && <p className="mt-3 rounded-lg bg-bg px-3 py-2 font-sans text-sm text-fg-muted">{request.justification}</p>}
            </CardContent>
          </Card>
        </div>
      </div>

      <DecisionDialog
        requestId={id}
        mode={decision}
        onClose={() => setDecision(null)}
        onDone={() => {
          setDecision(null);
          reload();
        }}
      />
      <RaiseRfqDialog
        request={request}
        open={raisingRfq}
        onClose={() => setRaisingRfq(false)}
        onCreated={(rfqId) => router.push(`/rfqs/${rfqId}`)}
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">{label}</dt>
      <dd className="text-fg">{value}</dd>
    </div>
  );
}

function DecisionDialog({
  requestId,
  mode,
  onClose,
  onDone,
}: {
  requestId: string;
  mode: "approve" | "reject" | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { run, pending, error, api } = useMutation();

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result =
      mode === "approve"
        ? await run(() => api.post(`/material-requests/${requestId}/approve`, { comment: optional(form.get("comment")) }))
        : await run(() => api.post(`/material-requests/${requestId}/reject`, { reason: String(form.get("reason")) }));
    if (result) onDone();
  }

  return (
    <Dialog
      open={mode !== null}
      onClose={onClose}
      title={mode === "reject" ? "Reject request" : "Approve request"}
      description={
        mode === "reject"
          ? "Rejection stops the chain immediately — remaining steps are skipped."
          : "If further approval steps apply, the request stays pending until they are all approved."
      }
      width="sm"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="decision" disabled={pending}>
            {pending ? "Saving…" : mode === "reject" ? "Reject" : "Approve"}
          </Button>
        </>
      }
    >
      <form id="decision" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        {mode === "reject" ? (
          <Field label="Reason">
            <Textarea name="reason" required placeholder="Why is this being rejected?" />
          </Field>
        ) : (
          <Field label="Comment">
            <Textarea name="comment" placeholder="Optional note for the record" />
          </Field>
        )}
      </form>
    </Dialog>
  );
}

function RaiseRfqDialog({
  request,
  open,
  onClose,
  onCreated,
}: {
  request: RequestDetail;
  open: boolean;
  onClose: () => void;
  onCreated: (rfqId: string) => void;
}) {
  const { run, pending, error, api } = useMutation();
  const { data: vendors } = useResource<VendorOption[]>("/vendors?limit=100&status=ACTIVE");
  const [selected, setSelected] = useState<string[]>([]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const created = await run(() =>
      api.post<{ id: string }>(`/material-requests/${request.id}/rfq`, {
        title: String(form.get("title")),
        scope: optional(form.get("scope")),
        terms: optional(form.get("terms")),
        dueAt: optional(form.get("dueAt")),
        vendorIds: selected,
      }),
    );
    if (created) onCreated(created.id);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Raise an RFQ"
      description="Creates a draft RFQ against this request. Vendors are emailed only when you send it."
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="raise-rfq" disabled={pending}>
            {pending ? "Creating…" : "Create draft RFQ"}
          </Button>
        </>
      }
    >
      <form id="raise-rfq" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Title">
          <Input name="title" required defaultValue={`RFQ for ${request.title}`} />
        </Field>
        <Field label="Scope">
          <Textarea name="scope" defaultValue="Supply and deliver to site as per the attached schedule." />
        </Field>
        <Field label="Terms">
          <Textarea name="terms" placeholder="Prices to remain firm for 30 days. Delivery to site included." />
        </Field>
        <Field label="Quotations due">
          <Input name="dueAt" type="date" />
        </Field>
        <Field label="Invite vendors" hint={`${selected.length} selected — blacklisted vendors are excluded.`}>
          <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
            {(vendors ?? []).map((vendor) => (
              <label key={vendor.id} className="flex items-center gap-2 rounded px-2 py-1 font-sans text-sm text-fg hover:bg-brand-50">
                <input
                  type="checkbox"
                  checked={selected.includes(vendor.id)}
                  onChange={(e) =>
                    setSelected((current) => (e.target.checked ? [...current, vendor.id] : current.filter((v) => v !== vendor.id)))
                  }
                  className="rounded border-border"
                />
                <span className="font-mono text-xs text-fg-subtle">{vendor.code}</span> {vendor.companyName}
              </label>
            ))}
          </div>
        </Field>
      </form>
    </Dialog>
  );
}
