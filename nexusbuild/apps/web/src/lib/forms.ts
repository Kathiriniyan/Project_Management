/** Empty form fields must be omitted, not sent as "" — zod's `.optional()` rejects empty strings on url/email fields. */
export function optional(value: FormDataEntryValue | null | undefined): string | undefined {
  const str = value === null || value === undefined ? "" : String(value).trim();
  return str === "" ? undefined : str;
}

export function optionalNumber(value: FormDataEntryValue | null | undefined): number | undefined {
  const str = optional(value);
  return str === undefined ? undefined : Number(str);
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? "—" : date.toISOString().slice(0, 10);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
