"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader, FilterBar } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select, Textarea } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { StatusChip } from "@/components/ui/status-chip";
import { FormError } from "@/components/ui/form-error";
import { Money } from "@/components/ui/money";
import { Skeleton } from "@/components/ui/skeleton";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { formatDate, optional } from "@/lib/forms";
import { INVOICE_STATUSES, PAYMENT_METHODS } from "@nexusbuild/contracts";

interface InvoiceRow {
  id: string;
  code: string;
  direction: string;
  status: string;
  issueDate: string;
  dueDate: string;
  totalAmount: string;
  paidAmount: string;
  currency: string;
  project: { id: string; name: string; code: string };
  vendor: { id: string; companyName: string } | null;
  clientName: string | null;
}

export default function InvoicesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <InvoicesList />
    </Suspense>
  );
}

function InvoicesList() {
  const searchParams = useSearchParams();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [direction, setDirection] = useState("");
  const [overdue, setOverdue] = useState(searchParams.get("overdue") === "true");
  const [paying, setPaying] = useState<InvoiceRow | null>(null);

  const query = new URLSearchParams({
    page: String(page),
    limit: "20",
    ...(status ? { status } : {}),
    ...(direction ? { direction } : {}),
    ...(overdue ? { overdue: "true" } : {}),
  });
  const { data, meta, loading, error, reload } = useResource<InvoiceRow[]>(`/invoices?${query}`);

  const columns: Column<InvoiceRow>[] = [
    { key: "code", label: "Invoice", render: (i) => <span className="font-mono text-xs text-fg-subtle">{i.code}</span> },
    {
      key: "party",
      label: "Party",
      render: (i) => (
        <div>
          <div className="font-semibold text-fg">{i.vendor?.companyName ?? i.clientName ?? "—"}</div>
          <div className="text-xs text-fg-subtle">
            {i.project.code} · {i.direction === "PAYABLE" ? "payable" : "receivable"}
          </div>
        </div>
      ),
    },
    { key: "issueDate", label: "Issued", render: (i) => formatDate(i.issueDate) },
    {
      key: "dueDate",
      label: "Due",
      render: (i) => {
        const late = new Date(i.dueDate) < new Date() && Number(i.paidAmount) < Number(i.totalAmount);
        return <span className={late ? "font-semibold text-status-rejected" : ""}>{formatDate(i.dueDate)}</span>;
      },
    },
    { key: "total", label: "Total", align: "right", render: (i) => <Money amount={i.totalAmount} currency={i.currency} /> },
    { key: "paid", label: "Paid", align: "right", render: (i) => <Money amount={i.paidAmount} currency={i.currency} /> },
    {
      key: "outstanding",
      label: "Outstanding",
      align: "right",
      render: (i) => (
        <span className="font-semibold">
          <Money amount={Number(i.totalAmount) - Number(i.paidAmount)} currency={i.currency} />
        </span>
      ),
    },
    { key: "status", label: "Status", render: (i) => <StatusChip status={i.status} /> },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (i) =>
        ["SENT", "PARTIALLY_PAID", "OVERDUE"].includes(i.status) ? (
          <Button variant="secondary" onClick={() => setPaying(i)}>
            Record payment
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader title="Invoices" subtitle={meta ? `${meta.total} invoice${meta.total === 1 ? "" : "s"}` : undefined} />

      {meta && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <SummaryTile label="Billed" value={String(meta.totalBilled ?? "0")} />
          <SummaryTile label="Paid" value={String(meta.totalPaid ?? "0")} />
          <SummaryTile label="Outstanding" value={String(meta.outstanding ?? "0")} tone="warning" />
        </div>
      )}

      <FilterBar>
        <Field label="Direction">
          <Select
            value={direction}
            onChange={(e) => {
              setDirection(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All</option>
            <option value="PAYABLE">Payable</option>
            <option value="RECEIVABLE">Receivable</option>
          </Select>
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
            {INVOICE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex items-center gap-2 pb-2.5 font-sans text-sm text-fg">
          <input
            type="checkbox"
            checked={overdue}
            onChange={(e) => {
              setOverdue(e.target.checked);
              setPage(1);
            }}
            className="rounded border-border"
          />
          Overdue only
        </label>
      </FilterBar>

      <DataTable
        columns={columns}
        rows={data ?? []}
        loading={loading}
        error={error}
        rowKey={(i) => i.id}
        emptyTitle="No invoices match"
        footer={<Pagination meta={meta} onPageChange={setPage} />}
      />

      <PaymentDialog
        invoice={paying}
        onClose={() => setPaying(null)}
        onDone={() => {
          setPaying(null);
          reload();
        }}
      />
    </div>
  );
}

function SummaryTile({ label, value, tone }: { label: string; value: string; tone?: "warning" }) {
  return (
    <Card>
      <CardContent>
        <p className="font-mono text-xs uppercase tracking-widest text-fg-muted">{label}</p>
        <p className={`mt-1 font-mono text-2xl font-bold ${tone === "warning" ? "text-status-pending" : "text-fg"}`}>
          <Money amount={value} />
        </p>
      </CardContent>
    </Card>
  );
}

function PaymentDialog({ invoice, onClose, onDone }: { invoice: InvoiceRow | null; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();
  const outstanding = invoice ? Number(invoice.totalAmount) - Number(invoice.paidAmount) : 0;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invoice) return;
    const form = new FormData(event.currentTarget);
    const result = await run(() =>
      api.post(`/invoices/${invoice.id}/payments`, {
        amount: Number(form.get("amount")),
        currency: invoice.currency,
        method: String(form.get("method")),
        referenceNo: optional(form.get("referenceNo")),
        paidOn: String(form.get("paidOn")),
        notes: optional(form.get("notes")),
      }),
    );
    if (result) onDone();
  }

  return (
    <Dialog
      open={invoice !== null}
      onClose={onClose}
      title={`Record payment — ${invoice?.code ?? ""}`}
      description={invoice ? `${invoice.currency} ${outstanding.toLocaleString()} outstanding.` : ""}
      width="sm"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="record-payment" disabled={pending}>
            {pending ? "Saving…" : "Record payment"}
          </Button>
        </>
      }
    >
      <form id="record-payment" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Amount">
          <Input name="amount" type="number" min="0.01" max={outstanding} step="0.01" required defaultValue={outstanding.toFixed(2)} />
        </Field>
        <Field label="Method">
          <Select name="method" defaultValue="BANK_TRANSFER">
            {PAYMENT_METHODS.map((method) => (
              <option key={method} value={method}>
                {method.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Paid on">
          <Input name="paidOn" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} />
        </Field>
        <Field label="Reference no.">
          <Input name="referenceNo" placeholder="Cheque or transfer reference" />
        </Field>
        <Field label="Notes">
          <Textarea name="notes" />
        </Field>
      </form>
    </Dialog>
  );
}
