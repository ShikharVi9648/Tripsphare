export function formatMinorMoney(amount: number, currency: string): string {
  const formatter = new Intl.NumberFormat("en", { style: "currency", currency });
  const exponent = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(amount / (10 ** exponent));
}
