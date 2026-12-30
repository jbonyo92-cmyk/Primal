import { SOL_DECIMALS, TOKEN_DECIMALS } from "./types";

export function parseUnits(input: string, decimals: number): bigint | null {
  const s = input.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  if (frac.length > decimals) return null;
  const padded = (frac + "0".repeat(decimals)).slice(0, decimals);
  try {
    return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(padded || "0");
  } catch {
    return null;
  }
}

export function formatUnits(amount: string, decimals: number, fracDigits = 4): string {
  const neg = amount.startsWith("-");
  let v = neg ? amount.slice(1) : amount;
  if (!/^\d+$/.test(v)) v = "0";
  const pad = v.padStart(decimals + 1, "0");
  const wholeRaw = pad.slice(0, pad.length - decimals);
  const fracFull = pad.slice(pad.length - decimals);
  const frac = fracFull.slice(0, fracDigits).replace(/0+$/, "");
  const grouped = wholeRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const body = frac ? `${grouped}.${frac}` : grouped;
  return neg ? `−${body}` : body;
}

export function formatToken(amount: string, fracDigits = 2): string {
  return formatUnits(amount, TOKEN_DECIMALS, fracDigits);
}

export function formatSol(amount: string, fracDigits = 4): string {
  return formatUnits(amount, SOL_DECIMALS, fracDigits);
}

export function formatPrice(lamportsPerToken: string): string {
  return formatUnits(lamportsPerToken, SOL_DECIMALS, 8);
}

export function cmp(a: string, b: string): number {
  const d = BigInt(a) - BigInt(b);
  return d < 0n ? -1 : d > 0n ? 1 : 0;
}

export function add(a: string, b: bigint): string {
  return (BigInt(a) + b).toString();
}

export function sub(a: string, b: bigint): string {
  return (BigInt(a) - b).toString();
}
