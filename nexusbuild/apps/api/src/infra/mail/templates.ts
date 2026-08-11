export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
}

/**
 * Plain-HTML layout today; swap the body of `layout()` for MJML-compiled
 * markup later without touching call sites — every template goes through
 * this one function.
 */
function layout(title: string, bodyHtml: string, bodyText: string): RenderedMail {
  const html = `
  <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;background:#F5F6F7;padding:32px;">
    <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #E5E7EB;border-radius:8px;overflow:hidden;">
      <div style="background:#161B22;padding:20px 24px;">
        <span style="font-family:'JetBrains Mono',monospace;font-weight:700;letter-spacing:0.08em;color:#F59300;text-transform:uppercase;">NEXUS BUILD</span>
      </div>
      <div style="padding:28px 24px;color:#14181F;font-size:14px;line-height:1.6;">
        ${bodyHtml}
      </div>
      <div style="padding:16px 24px;background:#F5F6F7;color:#8A93A0;font-size:12px;">
        NEXUS BUILD — Construction Project Management Platform
      </div>
    </div>
  </div>`;
  return { subject: title, html, text: bodyText };
}

function button(url: string, label: string): string {
  return `<p style="margin:24px 0;"><a href="${url}" style="background:#F59300;color:#000000;font-family:'JetBrains Mono',monospace;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block;">${label}</a></p>`;
}

export function welcomeInvitationMail(params: { orgName: string; inviterName: string; acceptUrl: string; expiresInDays: number }): RenderedMail {
  return layout(
    `You're invited to join ${params.orgName} on NEXUS BUILD`,
    `<p>${params.inviterName} invited you to join <strong>${params.orgName}</strong> on NEXUS BUILD.</p>
     ${button(params.acceptUrl, "Accept invitation")}
     <p>This link expires in ${params.expiresInDays} days.</p>`,
    `${params.inviterName} invited you to join ${params.orgName} on NEXUS BUILD.\nAccept: ${params.acceptUrl}\nExpires in ${params.expiresInDays} days.`,
  );
}

export function passwordResetMail(params: { resetUrl: string }): RenderedMail {
  return layout(
    "Reset your NEXUS BUILD password",
    `<p>We received a request to reset your password. This link is valid for 1 hour.</p>
     ${button(params.resetUrl, "Reset password")}
     <p>If you didn't request this, you can safely ignore this email.</p>`,
    `Reset your password: ${params.resetUrl}\nValid for 1 hour. If you didn't request this, ignore this email.`,
  );
}

export function passwordChangedMail(): RenderedMail {
  return layout(
    "Your NEXUS BUILD password was changed",
    `<p>Your password was just changed. If this wasn't you, contact your administrator immediately.</p>`,
    `Your password was just changed. If this wasn't you, contact your administrator immediately.`,
  );
}

export function suspiciousLoginMail(params: { ipAddress?: string; userAgent?: string }): RenderedMail {
  return layout(
    "Suspicious activity detected on your account",
    `<p>We detected reuse of an already-used sign-in token and revoked all active sessions as a precaution.</p>
     <p>IP: ${params.ipAddress ?? "unknown"}<br/>Device: ${params.userAgent ?? "unknown"}</p>
     <p>If this wasn't you, reset your password immediately.</p>`,
    `Suspicious activity detected — all sessions revoked. IP: ${params.ipAddress ?? "unknown"}, Device: ${params.userAgent ?? "unknown"}.`,
  );
}

export function accountLockedMail(params: { unlockMinutes: number }): RenderedMail {
  return layout(
    "Your NEXUS BUILD account is temporarily locked",
    `<p>Too many failed sign-in attempts. Your account is locked for ${params.unlockMinutes} minutes.</p>`,
    `Too many failed sign-in attempts. Locked for ${params.unlockMinutes} minutes.`,
  );
}

export function emailVerificationMail(params: { verifyUrl: string }): RenderedMail {
  return layout(
    "Verify your email address",
    `<p>Confirm this is your email address.</p>${button(params.verifyUrl, "Verify email")}`,
    `Verify your email: ${params.verifyUrl}`,
  );
}

// ─── Procurement ──────────────────────────────────────────────────────────

function itemsTable(items: Array<{ description: string; quantity: string; unit: string; unitPrice?: string }>): string {
  const rows = items
    .map(
      (i) =>
        `<tr><td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;">${i.description}</td>` +
        `<td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;text-align:right;">${i.quantity} ${i.unit}</td>` +
        (i.unitPrice ? `<td style="padding:6px 8px;border-bottom:1px solid #E5E7EB;text-align:right;">${i.unitPrice}</td>` : "") +
        `</tr>`,
    )
    .join("");
  return `<table style="width:100%;border-collapse:collapse;font-size:13px;margin:16px 0;">${rows}</table>`;
}

export function rfqInvitationMail(params: {
  orgName: string;
  rfqCode: string;
  title: string;
  scope?: string | null;
  dueAt?: string | null;
  terms?: string | null;
  items: Array<{ description: string; quantity: string; unit: string }>;
}): RenderedMail {
  return layout(
    `Request for quotation ${params.rfqCode} — ${params.title}`,
    `<p>${params.orgName} invites you to quote for <strong>${params.title}</strong> (${params.rfqCode}).</p>
     ${params.scope ? `<p>${params.scope}</p>` : ""}
     ${itemsTable(params.items)}
     ${params.dueAt ? `<p><strong>Quotations due:</strong> ${params.dueAt}</p>` : ""}
     ${params.terms ? `<p><strong>Terms:</strong> ${params.terms}</p>` : ""}
     <p>Please reply to this email with your quotation.</p>`,
    `RFQ ${params.rfqCode} — ${params.title}\n${params.items.map((i) => `${i.description}: ${i.quantity} ${i.unit}`).join("\n")}\n${params.dueAt ? `Due: ${params.dueAt}` : ""}`,
  );
}

export function quotationOutcomeMail(params: { vendorName: string; rfqCode: string; awarded: boolean; reason?: string | null }): RenderedMail {
  return params.awarded
    ? layout(
        `Your quotation for ${params.rfqCode} has been awarded`,
        `<p>Dear ${params.vendorName},</p><p>Your quotation against <strong>${params.rfqCode}</strong> has been accepted. A purchase order follows shortly.</p>`,
        `Your quotation for ${params.rfqCode} has been awarded. A purchase order follows shortly.`,
      )
    : layout(
        `Outcome of ${params.rfqCode}`,
        `<p>Dear ${params.vendorName},</p><p>Thank you for quoting against <strong>${params.rfqCode}</strong>. On this occasion the award went elsewhere.${params.reason ? ` ${params.reason}` : ""}</p>`,
        `Thank you for quoting against ${params.rfqCode}. The award went elsewhere.`,
      );
}

export function purchaseOrderIssuedMail(params: {
  orgName: string;
  poCode: string;
  vendorName: string;
  totalAmount: string;
  currency: string;
  expectedDeliveryDate?: string | null;
  deliveryAddress?: string | null;
  paymentTerms?: string | null;
  viewUrl: string;
  items: Array<{ description: string; quantity: string; unit: string; unitPrice: string }>;
}): RenderedMail {
  return layout(
    `Purchase order ${params.poCode} from ${params.orgName}`,
    `<p>Dear ${params.vendorName},</p>
     <p>${params.orgName} has issued purchase order <strong>${params.poCode}</strong>.</p>
     ${itemsTable(params.items)}
     <p><strong>Total:</strong> ${params.currency} ${params.totalAmount}</p>
     ${params.expectedDeliveryDate ? `<p><strong>Expected delivery:</strong> ${params.expectedDeliveryDate}</p>` : ""}
     ${params.deliveryAddress ? `<p><strong>Deliver to:</strong> ${params.deliveryAddress}</p>` : ""}
     ${params.paymentTerms ? `<p><strong>Payment terms:</strong> ${params.paymentTerms}</p>` : ""}
     ${button(params.viewUrl, "View purchase order")}`,
    `Purchase order ${params.poCode} from ${params.orgName}. Total ${params.currency} ${params.totalAmount}. View: ${params.viewUrl}`,
  );
}
