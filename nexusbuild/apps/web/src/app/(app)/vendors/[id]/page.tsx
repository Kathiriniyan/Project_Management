"use client";

import { use, useState } from "react";
import Link from "next/link";
import { Star } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select, Textarea } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { StatusChip } from "@/components/ui/status-chip";
import { FormError } from "@/components/ui/form-error";
import { Money } from "@/components/ui/money";
import { Skeleton } from "@/components/ui/skeleton";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { optional } from "@/lib/forms";
import { VENDOR_STATUSES } from "@nexusbuild/contracts";

interface Vendor {
  id: string;
  code: string;
  companyName: string;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  altPhone: string | null;
  website: string | null;
  addressLine1: string | null;
  city: string | null;
  country: string | null;
  taxId: string | null;
  categories: string[];
  status: string;
  rating: string | null;
  ratingCount: number;
  paymentTerms: string | null;
  creditLimit: string | null;
  notes: string | null;
  contacts: Array<{ id: string; name: string; role: string | null; email: string | null; phone: string | null; isPrimary: boolean }>;
  _count: { materials: number; purchaseOrders: number; quotations: number };
}

interface Performance {
  totalOrders: number;
  completedOrders: number;
  onTimeDeliveryPct: number | null;
  rejectionRatePct: number | null;
  totalSpend: string;
  currency: string;
  quotationsSubmitted: number;
  quotationsWon: number;
  winRatePct: number | null;
}

interface MaterialRow {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  unitPrice: string;
  currency: string;
  stockQty: string;
  isActive: boolean;
}

export default function VendorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: vendor, loading, error, reload } = useResource<Vendor>(`/vendors/${id}`);
  const { data: performance } = useResource<Performance>(`/vendors/${id}/performance`);
  const { data: materials, loading: materialsLoading } = useResource<MaterialRow[]>(`/vendors/${id}/materials`);

  const [rating, setRating] = useState(false);
  const [blacklisting, setBlacklisting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [addingContact, setAddingContact] = useState(false);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (error || !vendor) {
    return (
      <div className="mx-auto max-w-2xl py-20 text-center">
        <FormError message={error ?? "Vendor not found"} />
        <Link href="/vendors" className="font-mono text-xs font-semibold uppercase text-brand-600 hover:underline">
          ← Back to vendors
        </Link>
      </div>
    );
  }

  const materialColumns: Column<MaterialRow>[] = [
    { key: "sku", label: "SKU", render: (m) => <span className="font-mono text-xs text-fg-subtle">{m.sku ?? "—"}</span> },
    { key: "name", label: "Material", render: (m) => <span className="font-semibold">{m.name}</span> },
    { key: "unit", label: "Unit", render: (m) => m.unit },
    { key: "unitPrice", label: "Unit price", align: "right", render: (m) => <Money amount={m.unitPrice} currency={m.currency} /> },
    { key: "stockQty", label: "Stock", align: "right", render: (m) => Number(m.stockQty).toLocaleString() },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <PageHeader
        title={vendor.companyName}
        subtitle={`${vendor.code} · ${vendor.categories.join(", ") || "No categories"}`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button variant="secondary" onClick={() => setRating(true)}>
              Rate
            </Button>
            {vendor.status !== "BLACKLISTED" && (
              <Button variant="secondary" onClick={() => setBlacklisting(true)}>
                Blacklist
              </Button>
            )}
          </>
        }
      />

      <div className="flex items-center gap-3">
        <StatusChip status={vendor.status} />
        {vendor.rating && (
          <span className="inline-flex items-center gap-1 font-mono text-sm">
            <Star size={14} className="fill-brand-500 text-brand-500" />
            {Number(vendor.rating).toFixed(2)} <span className="text-fg-subtle">({vendor.ratingCount} ratings)</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 font-sans text-sm">
              <Detail label="Contact person" value={vendor.contactPerson} />
              <Detail label="Email" value={vendor.email} />
              <Detail label="Phone" value={vendor.phone} />
              <Detail label="Alt. phone" value={vendor.altPhone} />
              <Detail label="Website" value={vendor.website} />
              <Detail label="Tax ID" value={vendor.taxId} />
              <Detail label="Address" value={[vendor.addressLine1, vendor.city, vendor.country].filter(Boolean).join(", ")} />
              <Detail label="Payment terms" value={vendor.paymentTerms} />
              <Detail label="Credit limit" value={vendor.creditLimit ? `${Number(vendor.creditLimit).toLocaleString()}` : null} />
            </dl>
            {vendor.notes && <p className="mt-4 whitespace-pre-line rounded-lg bg-bg px-3 py-2 font-sans text-sm text-fg-muted">{vendor.notes}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Performance</CardTitle>
          </CardHeader>
          <CardContent>
            {performance ? (
              <dl className="space-y-3 font-sans text-sm">
                <Metric label="Purchase orders" value={String(performance.totalOrders)} />
                <Metric label="Completed" value={String(performance.completedOrders)} />
                <Metric label="On-time delivery" value={performance.onTimeDeliveryPct === null ? "No data" : `${performance.onTimeDeliveryPct.toFixed(1)}%`} />
                <Metric label="Rejection rate" value={performance.rejectionRatePct === null ? "No data" : `${performance.rejectionRatePct.toFixed(1)}%`} />
                <Metric label="Total spend" value={`${performance.currency} ${Number(performance.totalSpend).toLocaleString()}`} />
                <Metric label="Quotes won" value={`${performance.quotationsWon} / ${performance.quotationsSubmitted}`} />
                <Metric label="Win rate" value={performance.winRatePct === null ? "No data" : `${performance.winRatePct.toFixed(0)}%`} />
              </dl>
            ) : (
              <Skeleton className="h-40 w-full" />
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Contacts</CardTitle>
          <Button variant="secondary" onClick={() => setAddingContact(true)}>
            Add contact
          </Button>
        </CardHeader>
        <CardContent>
          {vendor.contacts.length === 0 ? (
            <p className="font-sans text-sm text-fg-subtle">No additional contacts recorded.</p>
          ) : (
            <ul className="divide-y divide-border">
              {vendor.contacts.map((contact) => (
                <li key={contact.id} className="flex items-center justify-between py-2">
                  <div>
                    <span className="font-sans text-sm font-semibold text-fg">{contact.name}</span>
                    {contact.isPrimary && <span className="ml-2 font-mono text-[10px] uppercase tracking-wider text-brand-600">primary</span>}
                    <div className="font-sans text-xs text-fg-subtle">
                      {[contact.role, contact.email, contact.phone].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div>
        <h2 className="mb-3 font-mono text-sm font-bold uppercase tracking-widest text-fg-muted">Catalog items ({vendor._count.materials})</h2>
        <DataTable
          columns={materialColumns}
          rows={materials ?? []}
          loading={materialsLoading}
          rowKey={(m) => m.id}
          emptyTitle="No catalog items from this vendor"
        />
      </div>

      <RateDialog vendorId={id} open={rating} onClose={() => setRating(false)} onDone={() => { setRating(false); reload(); }} />
      <BlacklistDialog vendorId={id} open={blacklisting} onClose={() => setBlacklisting(false)} onDone={() => { setBlacklisting(false); reload(); }} />
      <EditDialog vendor={vendor} open={editing} onClose={() => setEditing(false)} onDone={() => { setEditing(false); reload(); }} />
      <AddContactDialog vendorId={id} open={addingContact} onClose={() => setAddingContact(false)} onDone={() => { setAddingContact(false); reload(); }} />
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <dt className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">{label}</dt>
      <dd className="text-fg">{value || "—"}</dd>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">{label}</dt>
      <dd className="font-mono text-sm font-bold text-fg">{value}</dd>
    </div>
  );
}

function RateDialog({ vendorId, open, onClose, onDone }: { vendorId: string; open: boolean; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = await run(() => api.post(`/vendors/${vendorId}/rate`, { score: Number(form.get("score")), comment: optional(form.get("comment")) }));
    if (result) onDone();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Rate vendor"
      description="Ratings are averaged across every submission — one poor delivery won't erase a long record."
      width="sm"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="rate-vendor" disabled={pending}>
            {pending ? "Saving…" : "Submit rating"}
          </Button>
        </>
      }
    >
      <form id="rate-vendor" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Score">
          <Select name="score" defaultValue="4">
            {[5, 4, 3, 2, 1].map((score) => (
              <option key={score} value={score}>
                {score} — {["Unacceptable", "Poor", "Acceptable", "Good", "Excellent"][score - 1]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Comment">
          <Textarea name="comment" placeholder="What drove this rating?" />
        </Field>
      </form>
    </Dialog>
  );
}

function BlacklistDialog({ vendorId, open, onClose, onDone }: { vendorId: string; open: boolean; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = await run(() => api.post(`/vendors/${vendorId}/blacklist`, { reason: String(form.get("reason")) }));
    if (result) onDone();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Blacklist vendor"
      description="Blacklisted vendors cannot be invited to RFQs or issued purchase orders."
      width="sm"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="blacklist-vendor" disabled={pending}>
            {pending ? "Saving…" : "Blacklist"}
          </Button>
        </>
      }
    >
      <form id="blacklist-vendor" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Reason" hint="Recorded on the vendor and in the audit log.">
          <Textarea name="reason" required />
        </Field>
      </form>
    </Dialog>
  );
}

function EditDialog({ vendor, open, onClose, onDone }: { vendor: Vendor; open: boolean; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      companyName: String(form.get("companyName")),
      contactPerson: optional(form.get("contactPerson")),
      email: optional(form.get("email")),
      phone: optional(form.get("phone")),
      addressLine1: optional(form.get("addressLine1")),
      city: optional(form.get("city")),
      paymentTerms: optional(form.get("paymentTerms")),
      status: String(form.get("status")),
      notes: optional(form.get("notes")),
      categories: String(form.get("categories") ?? "")
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean),
    };
    const result = await run(() => api.patch(`/vendors/${vendor.id}`, payload));
    if (result) onDone();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Edit vendor"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="edit-vendor" disabled={pending}>
            {pending ? "Saving…" : "Save changes"}
          </Button>
        </>
      }
    >
      <form id="edit-vendor" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Company name">
          <Input name="companyName" defaultValue={vendor.companyName} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Contact person">
            <Input name="contactPerson" defaultValue={vendor.contactPerson ?? ""} />
          </Field>
          <Field label="Email">
            <Input name="email" type="email" defaultValue={vendor.email ?? ""} />
          </Field>
          <Field label="Phone">
            <Input name="phone" defaultValue={vendor.phone ?? ""} />
          </Field>
          <Field label="City">
            <Input name="city" defaultValue={vendor.city ?? ""} />
          </Field>
          <Field label="Address">
            <Input name="addressLine1" defaultValue={vendor.addressLine1 ?? ""} />
          </Field>
          <Field label="Payment terms">
            <Input name="paymentTerms" defaultValue={vendor.paymentTerms ?? ""} />
          </Field>
        </div>
        <Field label="Status">
          <Select name="status" defaultValue={vendor.status}>
            {VENDOR_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Categories" hint="Comma-separated">
          <Input name="categories" defaultValue={vendor.categories.join(", ")} />
        </Field>
        <Field label="Notes">
          <Textarea name="notes" defaultValue={vendor.notes ?? ""} />
        </Field>
      </form>
    </Dialog>
  );
}

function AddContactDialog({ vendorId, open, onClose, onDone }: { vendorId: string; open: boolean; onClose: () => void; onDone: () => void }) {
  const { run, pending, error, api } = useMutation();

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = await run(() =>
      api.post(`/vendors/${vendorId}/contacts`, {
        name: String(form.get("name")),
        role: optional(form.get("role")),
        email: optional(form.get("email")),
        phone: optional(form.get("phone")),
        isPrimary: form.get("isPrimary") === "on",
      }),
    );
    if (result) onDone();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add contact"
      width="sm"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="add-contact" disabled={pending}>
            {pending ? "Saving…" : "Add contact"}
          </Button>
        </>
      }
    >
      <form id="add-contact" onSubmit={onSubmit} className="space-y-4">
        <FormError message={error} />
        <Field label="Name">
          <Input name="name" required />
        </Field>
        <Field label="Role">
          <Input name="role" placeholder="Sales manager" />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" />
        </Field>
        <Field label="Phone">
          <Input name="phone" />
        </Field>
        <label className="flex items-center gap-2 font-sans text-sm text-fg">
          <input type="checkbox" name="isPrimary" className="rounded border-border" />
          Primary contact
        </label>
      </form>
    </Dialog>
  );
}
