"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { PageHeader, FilterBar } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Field, Textarea } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { StatusChip } from "@/components/ui/status-chip";
import { FormError } from "@/components/ui/form-error";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { optional } from "@/lib/forms";
import { VENDOR_STATUSES } from "@nexusbuild/contracts";

interface VendorRow {
  id: string;
  code: string;
  companyName: string;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  categories: string[];
  status: string;
  rating: string | null;
  ratingCount: number;
  onTimeDeliveryPct: string | null;
  creditLimit: string | null;
  _count: { materials: number; purchaseOrders: number; quotations: number };
}

export default function VendorsPage() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [creating, setCreating] = useState(false);

  const query = new URLSearchParams({ page: String(page), limit: "20", ...(q ? { q } : {}), ...(status ? { status } : {}) });
  const { data, meta, loading, error, reload } = useResource<VendorRow[]>(`/vendors?${query}`);

  const columns: Column<VendorRow>[] = [
    { key: "code", label: "Code", render: (v) => <span className="font-mono text-xs text-fg-subtle">{v.code}</span> },
    {
      key: "companyName",
      label: "Vendor",
      render: (v) => (
        <div>
          <div className="font-semibold text-fg">{v.companyName}</div>
          {v.contactPerson && <div className="text-xs text-fg-subtle">{v.contactPerson}</div>}
        </div>
      ),
    },
    {
      key: "contact",
      label: "Contact",
      render: (v) => (
        <div className="text-xs text-fg-muted">
          {v.email && <div>{v.email}</div>}
          {v.phone && <div>{v.phone}</div>}
        </div>
      ),
    },
    { key: "city", label: "City", render: (v) => v.city ?? "—" },
    {
      key: "categories",
      label: "Categories",
      render: (v) => (v.categories.length > 0 ? <span className="text-xs text-fg-muted">{v.categories.join(", ")}</span> : "—"),
    },
    {
      key: "rating",
      label: "Rating",
      align: "right",
      render: (v) =>
        v.rating ? (
          <span className="inline-flex items-center gap-1 font-mono text-xs">
            <Star size={12} className="fill-brand-500 text-brand-500" />
            {Number(v.rating).toFixed(1)}
            <span className="text-fg-subtle">({v.ratingCount})</span>
          </span>
        ) : (
          <span className="text-fg-subtle">—</span>
        ),
    },
    {
      key: "onTime",
      label: "On time",
      align: "right",
      render: (v) => (v.onTimeDeliveryPct ? `${Number(v.onTimeDeliveryPct).toFixed(0)}%` : <span className="text-fg-subtle">—</span>),
    },
    { key: "orders", label: "POs", align: "right", render: (v) => v._count.purchaseOrders },
    { key: "status", label: "Status", render: (v) => <StatusChip status={v.status} /> },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Vendors"
        subtitle={meta ? `${meta.total} vendor${meta.total === 1 ? "" : "s"}` : undefined}
        actions={<Button onClick={() => setCreating(true)}>New vendor</Button>}
      />

      <FilterBar>
        <Field label="Search" className="min-w-[220px] flex-1">
          <Input
            placeholder="Company, code, contact, email…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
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
            {VENDOR_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
        </Field>
      </FilterBar>

      <DataTable
        columns={columns}
        rows={data ?? []}
        loading={loading}
        error={error}
        rowKey={(v) => v.id}
        onRowClick={(v) => router.push(`/vendors/${v.id}`)}
        emptyTitle="No vendors match"
        emptyHint={<span className="font-sans text-sm text-fg-subtle">Add a vendor to start issuing RFQs and purchase orders.</span>}
        footer={<Pagination meta={meta} onPageChange={setPage} />}
      />

      <NewVendorDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={() => {
          setCreating(false);
          reload();
        }}
      />
    </div>
  );
}

function NewVendorDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const { run, pending, error, api } = useMutation();

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const categories = String(form.get("categories") ?? "")
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);

    const payload = {
      companyName: String(form.get("companyName")),
      contactPerson: optional(form.get("contactPerson")),
      email: optional(form.get("email")),
      phone: optional(form.get("phone")),
      city: optional(form.get("city")),
      country: optional(form.get("country")),
      taxId: optional(form.get("taxId")),
      paymentTerms: optional(form.get("paymentTerms")),
      creditLimit: form.get("creditLimit") ? Number(form.get("creditLimit")) : undefined,
      notes: optional(form.get("notes")),
      categories,
    };

    const result = await run(() => api.post("/vendors", payload));
    if (result) onCreated();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New vendor"
      description="A vendor code is assigned automatically."
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="new-vendor" disabled={pending}>
            {pending ? "Saving…" : "Create vendor"}
          </Button>
        </>
      }
    >
      <form id="new-vendor" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Company name">
          <Input name="companyName" required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Contact person">
            <Input name="contactPerson" />
          </Field>
          <Field label="Email">
            <Input name="email" type="email" />
          </Field>
          <Field label="Phone">
            <Input name="phone" />
          </Field>
          <Field label="Tax ID">
            <Input name="taxId" />
          </Field>
          <Field label="City">
            <Input name="city" />
          </Field>
          <Field label="Country">
            <Input name="country" defaultValue="Sri Lanka" />
          </Field>
          <Field label="Payment terms">
            <Input name="paymentTerms" placeholder="30 days net" />
          </Field>
          <Field label="Credit limit">
            <Input name="creditLimit" type="number" min="0" step="0.01" />
          </Field>
        </div>
        <Field label="Categories" hint="Comma-separated, e.g. Steel & Reinforcement, Masonry">
          <Input name="categories" />
        </Field>
        <Field label="Notes">
          <Textarea name="notes" />
        </Field>
      </form>
    </Dialog>
  );
}
