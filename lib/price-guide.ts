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
  /** GST-free charges with no fee set — calculated on the quote. */
  passedOn: string[];
  /** GST-free charges with a fee (registration by trailer layout). No GST on these. */
  gstFree: Record<string, number>;
  /** Percent of the build inc GST, per option id — motor vehicle duty. GST-free. */
  pctOfBuild: Record<string, number>;
  /** Option id → the group whose chosen length its per-metre rate multiplies. */
  perMetre: Record<string, string>;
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
const groupIds = (v: unknown): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, g] of Object.entries(v as Raw)) if (typeof g === "string" && g) out[k] = g;
  return out;
};
const ids = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : [];

/**
 * A guide as it arrived, made safe to read: every map and list present, and
 * anything that isn't the right shape dropped. Used for the public guide and
 * for a quote's own prices, so a dashboard a version behind (or ahead) can
 * leave a field out without the configurator falling over.
 */
export function readGuide(body: unknown): PriceGuide {
  const b = (body && typeof body === "object" ? body : {}) as Raw;
  return {
    types: amounts(b.types),
    options: amounts(b.options),
    passedOn: ids(b.passedOn),
    gstFree: amounts(b.gstFree),
    pctOfBuild: amounts(b.pctOfBuild),
    perMetre: groupIds(b.perMetre),
    unpriced: ids(b.unpriced),
  };
}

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
    const guide = readGuide(body);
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

/*
 * The dashboard's lib/build-charges, mirrored line for line: what a per-metre
 * extra is charged for, and duty as a percentage of the build inc GST. Kept
 * identical so a price shown here and the same build on a quote agree to the
 * cent — change one, change both.
 */

/** Metres from the length chosen in a group: "8400mm", or what was typed. Under 100 is metres already. */
export function lengthMetres(
  groupId: string | null | undefined,
  groups: { id: string; options: { id: string; name: string; custom?: boolean }[] }[],
  selected: Set<string>,
  typed: Record<string, string | undefined>,
): number | null {
  if (!groupId) return null;
  const g = groups.find((x) => x.id === groupId);
  const pick = g?.options.find((o) => selected.has(o.id));
  if (!pick) return null;
  const raw = pick.custom ? typed[pick.id] ?? "" : pick.name;
  const m = String(raw).replace(/,/g, "").match(/\d+(\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n >= 100 ? n / 1000 : n;
}

/** The build's price inc GST from its taxable total ex GST, rounded as the quote rounds. */
export const incGst = (taxableEx: number) => withGst(taxableEx).inc;

/** A percentage of the build inc GST, to the cent. */
export const pctOfBuild = (taxableEx: number, pct: number) => round2((incGst(taxableEx) * pct) / 100);
