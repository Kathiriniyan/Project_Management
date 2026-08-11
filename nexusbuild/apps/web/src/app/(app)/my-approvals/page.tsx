"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, X } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { PriorityChip } from "@/components/ui/status-chip";
import { FormError } from "@/components/ui/form-error";
import { Money } from "@/components/ui/money";
import { CardSkeleton } from "@/components/ui/skeleton";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { formatDate, optional } from "@/lib/forms";

interface PendingApproval {
  approvalId: string;
  step: number;
  request: {
    id: string;
    code: string;
    title: string;
    priority: string;
    estimatedTotal: string;
    currency: string;
    requiredByDate: string | null;
    submittedAt: string | null;
    project: { id: string; name: string; code: string };
    requestedBy: { id: string; firstName: string; lastName: string };
    _count: { items: number };
  };
}

export default function MyApprovalsPage() {
  const { data, loading, error, reload } = useResource<PendingApproval[]>("/my-approvals");
  const [decision, setDecision] = useState<{ requestId: string; mode: "approve" | "reject"; code: string } | null>(null);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        title="My approvals"
        subtitle={data ? `${data.length} request${data.length === 1 ? "" : "s"} waiting on you` : "Requests where your role owns the current step"}
      />

      <FormError message={error} />

      {loading ? (
        <CardSkeleton rows={3} />
      ) : (data ?? []).length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center">
            <p className="font-mono text-sm uppercase tracking-wide text-fg-muted">Nothing waiting on you</p>
            <p className="mt-2 font-sans text-sm text-fg-subtle">
              Requests appear here once they reach a step your role owns. You can never approve your own request.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {(data ?? []).map(({ approvalId, step, request }) => (
            <Card key={approvalId}>
              <CardContent className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-[240px] flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-fg-subtle">{request.code}</span>
                    <PriorityChip priority={request.priority} />
                    <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">Step {step}</span>
                  </div>
                  <Link href={`/material-requests/${request.id}`} className="font-sans text-base font-bold text-fg hover:text-brand-600">
                    {request.title}
                  </Link>
                  <p className="font-sans text-xs text-fg-subtle">
                    {request.project.code} — {request.project.name} · {request._count.items} line{request._count.items === 1 ? "" : "s"} · raised by{" "}
                    {request.requestedBy.firstName} {request.requestedBy.lastName}
                    {request.requiredByDate ? ` · required by ${formatDate(request.requiredByDate)}` : ""}
                  </p>
                </div>

                <div className="text-right">
                  <div className="font-mono text-lg font-bold text-fg">
                    <Money amount={request.estimatedTotal} currency={request.currency} />
                  </div>
                  <p className="font-sans text-xs text-fg-subtle">submitted {formatDate(request.submittedAt)}</p>
                </div>

                <div className="flex gap-2">
                  <Button onClick={() => setDecision({ requestId: request.id, mode: "approve", code: request.code })}>
                    <Check size={14} /> Approve
                  </Button>
                  <Button variant="secondary" onClick={() => setDecision({ requestId: request.id, mode: "reject", code: request.code })}>
                    <X size={14} /> Reject
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <DecisionDialog
        decision={decision}
        onClose={() => setDecision(null)}
        onDone={() => {
          setDecision(null);
          reload();
        }}
      />
    </div>
  );
}

function DecisionDialog({
  decision,
  onClose,
  onDone,
}: {
  decision: { requestId: string; mode: "approve" | "reject"; code: string } | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { run, pending, error, api } = useMutation();

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decision) return;
    const form = new FormData(event.currentTarget);
    const result =
      decision.mode === "approve"
        ? await run(() => api.post(`/material-requests/${decision.requestId}/approve`, { comment: optional(form.get("comment")) }))
        : await run(() => api.post(`/material-requests/${decision.requestId}/reject`, { reason: String(form.get("reason")) }));
    if (result) onDone();
  }

  return (
    <Dialog
      open={decision !== null}
      onClose={onClose}
      title={decision?.mode === "reject" ? `Reject ${decision.code}` : `Approve ${decision?.code ?? ""}`}
      width="sm"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="approval-decision" disabled={pending}>
            {pending ? "Saving…" : decision?.mode === "reject" ? "Reject" : "Approve"}
          </Button>
        </>
      }
    >
      <form id="approval-decision" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        {decision?.mode === "reject" ? (
          <Field label="Reason">
            <Textarea name="reason" required />
          </Field>
        ) : (
          <Field label="Comment">
            <Textarea name="comment" placeholder="Optional" />
          </Field>
        )}
      </form>
    </Dialog>
  );
}
