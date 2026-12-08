/**
 * The configurator's price guide, from the Arrow dashboard.
 *
 * The dashboard works the prices out the same way it prices a quote and sends
 * sell prices only, ex GST. It asks for the PUSH_NOTIFY_SECRET the two already
 * share for new-lead notifications, and the dashboard origin is taken from
 * DASHBOARD_PUSH_URL, so nothing new needs setting up.
 *
 * Null whenever prices shouldn't show: switched off in the dashboard, the
 * dashboard unreachable, or an answer that doesn't look right. The
 * configurator then works exactly as it did, without prices.
 */

export interface PriceGuide {
  /** Body price per type id, ex GST. */
  types: Record<string, number>;
  /** Sell per option id, ex GST. */
  options: Record<string, number>;
  /** Registration and stamp duty — calculated on the quote. */
  passedOn: string[];
  /** Extras with no price yet — priced on the quote. */
  unpriced: string[];
}

type Raw = Record<string, unknown>;

const amounts = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, n] of Object.entries(v as Raw))
    if (typeof n === "number" && Number.isFinite(n) && n > 0) out[k] = n;
  return out;
};
const ids = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : [];

export async function getPriceGuide(): Promise<PriceGuide | null> {
  const push = process.env.DASHBOARD_PUSH_URL;
  const secret = process.env.PUSH_NOTIFY_SECRET;
  if (!push || !secret) return null;
  try {
    const url = new URL("/api/price-guide", new URL(push).origin);
    const res = await fetch(url, {
      headers: { "x-push-secret": secret },
      // Refreshed with the page, every five minutes — not on every visit.
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as Raw;
    if (body.enabled !== true) return null;
    const guide: PriceGuide = {
      types: amounts(body.types),
      options: amounts(body.options),
      passedOn: ids(body.passedOn),
      unpriced: ids(body.unpriced),
    };
    return Object.keys(guide.types).length > 0 ? guide : null;
  } catch (err) {
    console.error("[price-guide] read failed", err);
    return null;
  }
}

/** Two decimals, always: a price guide shows the figure, not a rounding of it. */
export const money = (n: number) =>
  n.toLocaleString("en-AU", { style: "currency", currency: "AUD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Ex GST, the GST on it, and the total — the same order of rounding as the quote. */
export function withGst(exRaw: number) {
  const ex = round2(exRaw);
  const gst = round2(ex * 0.1);
  return { ex, gst, inc: round2(ex + gst) };
}
