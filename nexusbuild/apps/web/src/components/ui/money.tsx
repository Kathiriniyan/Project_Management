export function Money({ amount, currency = "LKR" }: { amount: number | string; currency?: string }) {
  const value = typeof amount === "string" ? Number(amount) : amount;
  const formatted = new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
  return <span className="font-mono tabular-nums">{formatted}</span>;
}
