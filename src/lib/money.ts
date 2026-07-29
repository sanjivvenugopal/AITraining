// Money is stored everywhere as whole cents so arithmetic is exact.
// These helpers are the only place cents get turned into something human.

const formatter = new Intl.NumberFormat("en-AU", {
  style: "currency",
  currency: "AUD",
  minimumFractionDigits: 2,
});

/** 129900 -> "$1,299.00" */
export function formatMoney(cents: number): string {
  return formatter.format(cents / 100);
}

/** 129900 -> "$1,299" — drops ".00" for tidier headline figures. */
export function formatMoneyShort(cents: number): string {
  const full = formatMoney(cents);
  return full.endsWith(".00") ? full.slice(0, -3) : full;
}
