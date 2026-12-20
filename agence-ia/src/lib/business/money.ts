/**
 * Calculs d'argent déterministes : tout est en centimes entiers (jamais de virgule flottante
 * pour un montant final). Les taux sont en points de base (1 % = 100 pb).
 */

/** Arrondi « au demi supérieur » d'une division entière positive ou négative. */
export function divRound(num: number, den: number): number {
  if (den === 0) throw new Error("division par zéro");
  const sign = Math.sign(num) * Math.sign(den);
  const a = Math.abs(num);
  const b = Math.abs(den);
  return sign * Math.floor((a * 2 + b) / (b * 2));
}

/** Applique un taux en points de base à un montant en centimes. */
export function applyBp(cents: number, bp: number): number {
  return divRound(cents * bp, 10_000);
}

/** Lit un montant saisi (« 1 234,56 », « 1234.5 », « 12 € ») et renvoie des centimes, ou null. */
export function parseMoney(input: string): number | null {
  const cleaned = input.replace(/[\s\u00a0\u202f€$£]/g, "").replace(/[A-Za-z]/g, "");
  if (!cleaned) return null;
  const normalized = cleaned.includes(",") && cleaned.includes(".")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned.replace(",", ".");
  if (!/^-?\d+(\.\d{0,2})?$/.test(normalized)) return null;
  const [int, dec = ""] = normalized.replace("-", "").split(".");
  const cents = Number(int) * 100 + Number((dec + "00").slice(0, 2));
  return normalized.startsWith("-") ? -cents : cents;
}

/** Lit un pourcentage (« 20 », « 5,5 ») et renvoie des points de base, ou null. */
export function parsePercent(input: string): number | null {
  const n = input.replace(/[\s%]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{0,2})?$/.test(n)) return null;
  const [int, dec = ""] = n.split(".");
  return Number(int) * 100 + Number((dec + "00").slice(0, 2));
}

/** Lit une quantité (« 2 », « 1,5 ») et renvoie des millièmes, ou null. */
export function parseQty(input: string): number | null {
  const n = input.replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{0,3})?$/.test(n)) return null;
  const [int, dec = ""] = n.split(".");
  return Number(int) * 1000 + Number((dec + "000").slice(0, 3));
}

export function formatMoney(cents: number, currency = "EUR"): string {
  try {
    return new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

export function formatPercent(bp: number): string {
  return `${(bp / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;
}

export function formatQty(milli: number): string {
  return (milli / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 3 });
}

export const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "CAD", "AUD", "XOF", "MAD"] as const;
