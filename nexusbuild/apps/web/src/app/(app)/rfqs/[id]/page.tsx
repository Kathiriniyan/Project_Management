"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Send, Trophy } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Tbody, Td, Th, Thead } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { StatusChip } from "@/components/ui/status-chip";
import { FormError } from "@/components/ui/form-error";
import { Money } from "@/components/ui/money";
import { Skeleton } from "@/components/ui/skeleton";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { formatDate } from "@/lib/forms";
import type { ComparisonResult } from "@nexusbuild/contracts";

interface RfqDetail {
  id: string;
  code: string;
  title: string;
  scope: string | null;
  terms: string | null;
  status: string;
  issuedAt: string | null;
  dueAt: string | null;
  closedAt: string | null;
  awardedQuotationId: string | null;
  project: { id: string; name: string; code: string };
  request: { id: string; code: string; title: string; currency: string } | null;
  vendors: Array<{
    vendorId: string;
    invitedAt: string;
    respondedAt: string | null;
    vendor: { id: string; code: string; companyName: string; email: string | null; status: string };
  }>;
  quotations: Array<{ id: string; code: string; status: string; totalAmount: string; currency: string; vendor: { id: string; companyName: string } }>;
}

export default function RfqDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { data: rfq, loading, error, reload } = useResource<RfqDetail>(`/rfqs/${id}`);
  const { run, pending, error: actionError, api } = useMutation();
  const [awarding, setAwarding] = useState<{ quotationId: string; vendorName: string } | null>(null);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (error || !rfq) {
    return (
      <div className="mx-auto max-w-2xl py-20 text-center">
        <FormError message={error ?? "RFQ not found"} />
        <Link href="/rfqs" className="font-mono text-xs font-semibold uppercase text-brand-600 hover:underline">
          ← Back to RFQs
        </Link>
      </div>
    );
  }

  async function act(path: string) {
    const result = await run(() => api.post(`/rfqs/${id}/${path}`));
    if (result) reload();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <PageHeader
        title={rfq.title}
        subtitle={`${rfq.code} · ${rfq.project.code}${rfq.request ? ` · from ${rfq.request.code}` : ""}`}
        actions={
          <>
            {rfq.status === "DRAFT" && (
              <Button onClick={() => act("send")} disabled={pending || rfq.vendors.length === 0}>
                <Send size={14} /> {pending ? "Sending…" : `Send to ${rfq.vendors.length} vendor${rfq.vendors.length === 1 ? "" : "s"}`}
              </Button>
            )}
            {rfq.status === "SENT" && (
              <>
                <Link href={`/quotations/new?rfqId=${rfq.id}`}>
                  <Button>Record a quotation</Button>
                </Link>
                <Button variant="secondary" onClick={() => act("close")} disabled={pending}>
                  Close RFQ
                </Button>
              </>
            )}
            {rfq.status !== "AWARDED" && rfq.status !== "CANCELLED" && (
              <Button variant="ghost" onClick={() => act("cancel")} disabled={pending}>
                Cancel
              </Button>
            )}
          </>
        }
      />

      <FormError message={actionError} />

      <div className="flex flex-wrap items-center gap-3">
        <StatusChip status={rfq.status} />
        <span className="font-sans text-sm text-fg-muted">
          Issued {formatDate(rfq.issuedAt)} · due {formatDate(rfq.dueAt)}
          {rfq.closedAt ? ` · closed ${formatDate(rfq.closedAt)}` : ""}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Scope &amp; terms</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 font-sans text-sm text-fg-muted">
            <p>{rfq.scope || "No scope recorded."}</p>
            {rfq.terms && (
              <div className="rounded-lg bg-bg px-3 py-2">
                <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">Terms</span>
                <p className="text-fg">{rfq.terms}</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Invited vendors</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {rfq.vendors.map((invite) => (
                <li key={invite.vendorId} className="flex items-center justify-between py-2">
                  <div>
                    <Link href={`/vendors/${invite.vendor.id}`} className="font-sans text-sm font-semibold text-fg hover:text-brand-600">
                      {invite.vendor.companyName}
                    </Link>
                    <p className="font-sans text-xs text-fg-subtle">{invite.vendor.email ?? "No email on file"}</p>
                  </div>
                  <StatusChip status={invite.respondedAt ? "SUBMITTED" : "PENDING"} />
                </li>
              ))}
              {rfq.vendors.length === 0 && <li className="py-2 font-sans text-sm text-fg-subtle">No vendors invited yet.</li>}
            </ul>
          </CardContent>
        </Card>
      </div>

      <ComparisonMatrix rfqId={id} awardable={rfq.status === "SENT" || rfq.status === "CLOSED"} onAward={(quotationId, vendorName) => setAwarding({ quotationId, vendorName })} />

      <Dialog
        open={awarding !== null}
        onClose={() => setAwarding(null)}
        title="Award this quotation"
        description={
          awarding
            ? `Awarding to ${awarding.vendorName} rejects every other quotation on this RFQ, closes the RFQ, drafts a purchase order, and emails all invited vendors.`
            : ""
        }
        width="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAwarding(null)}>
              Cancel
            </Button>
            <Button
              disabled={pending}
              onClick={async () => {
                if (!awarding) return;
                const result = await run(() => api.post<{ purchaseOrder: { id: string } }>(`/rfqs/${id}/award`, { quotationId: awarding.quotationId }));
                if (result) router.push(`/purchase-orders/${result.purchaseOrder.id}`);
              }}
            >
              <Trophy size={14} /> {pending ? "Awarding…" : "Award and draft PO"}
            </Button>
          </>
        }
      >
        <FormError message={actionError} />
        <p className="font-sans text-sm text-fg-muted">This cannot be undone from the UI — the purchase order would have to be cancelled instead.</p>
      </Dialog>
    </div>
  );
}

/**
 * The comparison matrix (ticket 10.3/10.8). Lines are normalised server-side so
 * the same item from three vendors lands on one row; the cheapest cell per row
 * and the cheapest quotation overall are marked, because "which is actually
 * cheapest" is the only question this screen exists to answer.
 */
function ComparisonMatrix({
  rfqId,
  awardable,
  onAward,
}: {
  rfqId: string;
  awardable: boolean;
  onAward: (quotationId: string, vendorName: string) => void;
}) {
  const { data, loading, error } = useResource<ComparisonResult>(`/rfqs/${rfqId}/comparison`);

  if (loading) return <Skeleton className="h-56 w-full" />;
  if (error) return <FormError message={error} />;
  if (!data || data.totals.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="font-mono text-sm uppercase tracking-wide text-fg-muted">No quotations recorded yet</p>
          <p className="mt-2 font-sans text-sm text-fg-subtle">Record each vendor&apos;s quotation and the comparison builds itself.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader>
        <CardTitle>Quotation comparison</CardTitle>
      </CardHeader>
      <div className="overflow-x-auto">
        <Table>
          <Thead>
            <tr>
              <Th className="min-w-[220px]">Item</Th>
              <Th className="text-right">Qty</Th>
              {data.totals.map((total) => (
                <Th key={total.quotationId} className="min-w-[140px] text-right">
                  <div className="text-fg">{total.vendorName}</div>
                  <div className="font-normal normal-case tracking-normal text-fg-subtle">
                    {total.status === "AWARDED" ? "awarded" : total.validUntil ? `valid to ${formatDate(total.validUntil)}` : " "}
                  </div>
                </Th>
              ))}
            </tr>
          </Thead>
          <Tbody>
            {data.rows.map((row) => (
              <tr key={row.key}>
                <Td>
                  <span className="font-semibold text-fg">{row.description}</span>
                </Td>
                <Td className="text-right font-mono text-xs">
                  {Number(row.quantity).toLocaleString()} {row.unit}
                </Td>
                {data.totals.map((total) => {
                  const cell = row.cells.find((c) => c.quotationId === total.quotationId);
                  if (!cell) {
                    return (
                      <Td key={total.quotationId} className="text-right text-fg-subtle">
                        —
                      </Td>
                    );
                  }
                  return (
                    <Td key={total.quotationId} className="text-right">
                      <div className={cell.isLowest ? "font-bold text-status-approved" : "text-fg"}>
                        <Money amount={cell.unitPrice} currency={data.currency} />
                      </div>
                      <div className="font-sans text-[11px] text-fg-subtle">
                        {cell.leadTimeDays !== null ? `${cell.leadTimeDays} d lead` : " "}
                      </div>
                    </Td>
                  );
                })}
              </tr>
            ))}

            <tr className="bg-bg">
              <Td colSpan={2} className="font-mono text-xs uppercase tracking-widest text-fg-muted">
                Total
              </Td>
              {data.totals.map((total) => (
                <Td key={total.quotationId} className="text-right">
                  <div className={total.isLowestOverall ? "font-mono text-base font-bold text-status-approved" : "font-mono text-base font-bold text-fg"}>
                    <Money amount={total.totalAmount} currency={data.currency} />
                  </div>
                  {total.isLowestOverall && <div className="font-mono text-[10px] uppercase tracking-wider text-status-approved">lowest</div>}
                </Td>
              ))}
            </tr>

            <tr>
              <Td colSpan={2} />
              {data.totals.map((total) => (
                <Td key={total.quotationId} className="text-right">
                  <div className="flex flex-col items-end gap-1">
                    <Link href={`/quotations/${total.quotationId}`} className="font-mono text-[11px] uppercase text-brand-600 hover:underline">
                      View quote
                    </Link>
                    {awardable && total.status !== "AWARDED" && total.status !== "REJECTED" && (
                      <Button variant="secondary" onClick={() => onAward(total.quotationId, total.vendorName)}>
                        Award
                      </Button>
                    )}
                    {total.status === "AWARDED" && <StatusChip status="AWARDED" />}
                  </div>
                </Td>
              ))}
            </tr>
          </Tbody>
        </Table>
      </div>
    </Card>
  );
}
