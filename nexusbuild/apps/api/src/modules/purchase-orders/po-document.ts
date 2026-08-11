import type { Prisma } from "@prisma/client";

type PoForDocument = Prisma.PurchaseOrderGetPayload<{
  include: {
    project: { select: { id: true; name: true; code: true } };
    vendor: { select: { id: true; code: true; companyName: true; email: true; contactPerson: true; addressLine1: true; city: true } };
    items: { include: { material: { select: { id: true; name: true; sku: true } } } };
  };
}>;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * The vendor-facing purchase order, as a self-contained printable page.
 *
 * 07-ROADMAP-BACKLOG.md 10.5 calls for a worker-rendered PDF (Puppeteer). That
 * pulls a ~300MB headless Chromium into the image for one document, so this
 * ships the same document as print-optimised HTML — `@page` sizing, no external
 * assets — and the browser's print-to-PDF produces the file. Swapping in a
 * renderer later only has to consume this same HTML.
 */
export function renderPurchaseOrderHtml(po: PoForDocument, orgName: string): string {
  const money = (value: Prisma.Decimal) => `${po.currency} ${Number(value).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
  const date = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : "—");

  const rows = po.items
    .map(
      (item, index) => `
      <tr>
        <td>${index + 1}</td>
        <td>${escapeHtml(item.description)}${item.material?.sku ? `<br><small>${escapeHtml(item.material.sku)}</small>` : ""}</td>
        <td class="num">${Number(item.quantity).toLocaleString()} ${item.unit}</td>
        <td class="num">${money(item.unitPrice)}</td>
        <td class="num">${Number(item.taxRatePct)}%</td>
        <td class="num">${money(item.lineTotal)}</td>
      </tr>`,
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(po.code)} — ${escapeHtml(orgName)}</title>
<style>
  @page { size: A4; margin: 18mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, "Segoe UI", Arial, sans-serif; color: #14181F; font-size: 12px; margin: 0; }
  header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #F59300; padding-bottom: 12px; }
  .brand { font-family: ui-monospace, "SF Mono", Menlo, monospace; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; font-size: 15px; }
  .doc-title { text-align: right; }
  .doc-title h1 { margin: 0; font-size: 20px; letter-spacing: .06em; text-transform: uppercase; }
  .doc-title .code { font-family: ui-monospace, Menlo, monospace; color: #6B7280; }
  .panels { display: flex; gap: 24px; margin: 20px 0; }
  .panel { flex: 1; border: 1px solid #E5E7EB; border-radius: 6px; padding: 12px; }
  .panel h2 { margin: 0 0 6px; font-size: 10px; letter-spacing: .1em; text-transform: uppercase; color: #6B7280; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th { background: #F5F6F7; text-align: left; font-size: 10px; letter-spacing: .08em; text-transform: uppercase; color: #6B7280; padding: 8px; border-bottom: 1px solid #E5E7EB; }
  td { padding: 8px; border-bottom: 1px solid #EEF0F2; vertical-align: top; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  tfoot td { border: none; padding: 4px 8px; }
  tfoot .total td { font-weight: 700; border-top: 2px solid #14181F; font-size: 13px; }
  footer { margin-top: 32px; display: flex; justify-content: space-between; color: #6B7280; }
  .sign { width: 200px; border-top: 1px solid #14181F; padding-top: 6px; margin-top: 48px; }
</style>
</head>
<body>
  <header>
    <div>
      <div class="brand">${escapeHtml(orgName)}</div>
      <div>Project ${escapeHtml(po.project.code)} — ${escapeHtml(po.project.name)}</div>
    </div>
    <div class="doc-title">
      <h1>Purchase Order</h1>
      <div class="code">${escapeHtml(po.code)}</div>
      <div>Issued ${date(po.issuedAt)}</div>
    </div>
  </header>

  <div class="panels">
    <div class="panel">
      <h2>Supplier</h2>
      <strong>${escapeHtml(po.vendor.companyName)}</strong> (${escapeHtml(po.vendor.code)})<br>
      ${po.vendor.contactPerson ? `${escapeHtml(po.vendor.contactPerson)}<br>` : ""}
      ${po.vendor.addressLine1 ? `${escapeHtml(po.vendor.addressLine1)}<br>` : ""}
      ${po.vendor.city ? `${escapeHtml(po.vendor.city)}<br>` : ""}
      ${po.vendor.email ? escapeHtml(po.vendor.email) : ""}
    </div>
    <div class="panel">
      <h2>Delivery</h2>
      ${po.deliveryAddress ? `${escapeHtml(po.deliveryAddress)}<br>` : "As per site instruction<br>"}
      Expected: ${date(po.expectedDeliveryDate)}<br>
      Payment terms: ${po.paymentTerms ? escapeHtml(po.paymentTerms) : "—"}
    </div>
  </div>

  <table>
    <thead>
      <tr><th>#</th><th>Description</th><th class="num">Qty</th><th class="num">Unit price</th><th class="num">Tax</th><th class="num">Amount</th></tr>
    </thead>
    <tbody>${rows}</tbody>
    <tfoot>
      <tr><td colspan="4"></td><td class="num">Subtotal</td><td class="num">${money(po.subtotal)}</td></tr>
      <tr><td colspan="4"></td><td class="num">Tax</td><td class="num">${money(po.taxAmount)}</td></tr>
      <tr class="total"><td colspan="4"></td><td class="num">Total</td><td class="num">${money(po.totalAmount)}</td></tr>
    </tfoot>
  </table>

  ${po.notes ? `<p><strong>Notes:</strong> ${escapeHtml(po.notes)}</p>` : ""}

  <footer>
    <div class="sign">Authorised signature</div>
    <div class="sign">Supplier acknowledgement</div>
  </footer>
</body>
</html>`;
}
