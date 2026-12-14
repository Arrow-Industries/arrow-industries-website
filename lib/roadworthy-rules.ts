/**
 * The booking rules the roadworthy form, its time picker and its server action
 * all have to agree on. They used to be written out separately in each, and
 * drifted: the calendar offered a day the action then refused, and a short
 * re-check was booked at the length of a full inspection.
 *
 * Nothing here touches the database or the mailer, so each rule can be checked
 * on its own. They mirror the dashboard's lib/roadworthy.ts (rwcStandardMins,
 * rwcBlockedRanges, rwcHitsBlock) and lib/shop-time.ts; change both together.
 */

/** The workshop's clock. The server runs as UTC, which is the day before until about 11 am here. */
export const SHOP_TZ = "Australia/Melbourne";

/** How far ahead the date picker reaches, counted from the first day the notice period allows. */
export const RWC_HORIZON_DAYS = 56;

const YMD = /^\d{4}-\d{2}-\d{2}$/;
/** A time a customer sends: a real 24-hour clock time. */
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** A time in the settings file, tested the way the dashboard tests it so a closure reads the same in both. */
const CFG_HHMM = /^\d{2}:\d{2}$/;

export const rwcToMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** "13:30" as a customer reads it: 1:30 pm. */
export const rwcClock = (mins: number) => {
  const h = Math.floor(mins / 60);
  return `${((h + 11) % 12) + 1}:${String(mins % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

/* ---------- What is being booked ---------- */

/** A full roadworthy, a 2nd inspection (re-check of what failed) or a defect clearance. */
export type RwcKind = "rwc" | "second" | "defect";

/**
 * The kind a request is, from what the form sent.
 *
 * A defect clearance is never a "2nd inspection" on this form: the question is
 * only asked of a roadworthy, and an answer left over from before the customer
 * switched to a defect clearance must not travel with it.
 */
export const rwcKindOf = (service: unknown, round: unknown): RwcKind =>
  service === "defect" ? "defect" : round === "second" ? "second" : "rwc";

/** A kind sent by the browser to the slot lookups; anything else is a full roadworthy. */
export const asRwcKind = (v: unknown): RwcKind => (v === "second" || v === "defect" ? v : "rwc");

export interface RwcDurations {
  /** A full inspection, in minutes. */
  durationMins: number;
  /** A 2nd inspection re-checks what failed, so it is booked shorter. */
  secondDurationMins: number;
  /** A defect clearance looks at the defect, not the whole vehicle. */
  defectDurationMins: number;
}

const num = (v: unknown): number =>
  typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;

/** The three lengths from the dashboard's settings, with its defaults (90 / 30 / 30) for anything missing. */
export function rwcDurations(cfg: Record<string, unknown> | null | undefined): RwcDurations {
  const short = (v: unknown) => (num(v) >= 15 ? Math.min(600, Math.round(num(v))) : 30);
  return {
    durationMins: num(cfg?.durationMins) >= 15 ? Math.round(num(cfg?.durationMins)) : 90,
    secondDurationMins: short(cfg?.secondDurationMins),
    defectDurationMins: short(cfg?.defectDurationMins),
  };
}

/** How long this kind of visit is booked for. */
export function rwcKindMins(d: RwcDurations, kind: RwcKind): number {
  const mins = kind === "second" ? d.secondDurationMins : kind === "defect" ? d.defectDurationMins : d.durationMins;
  return Math.max(15, Math.round(mins) || d.durationMins || 90);
}

/* ---------- Closures ---------- */

export interface RwcClosedWindow {
  /** Minutes since midnight. */
  start: number;
  end: number;
  reason: string;
}

/**
 * What the closures do to one date.
 *
 * A closure with no times shuts the whole day. One with a start and an end
 * only takes that window out, and the rest of the day is open. Takes the list
 * as the settings file holds it, so the time picker and the action read it
 * through the same rule.
 */
export function rwcClosuresOn(
  closures: unknown,
  date: string,
): { wholeDay: { reason: string } | null; windows: RwcClosedWindow[] } {
  let wholeDay: { reason: string } | null = null;
  const windows: RwcClosedWindow[] = [];
  for (const c of Array.isArray(closures) ? closures : []) {
    if (!c || typeof c !== "object") continue;
    const { from, to, reason, start, end } = c as Record<string, unknown>;
    if (typeof from !== "string" || typeof to !== "string" || !YMD.test(from) || !YMD.test(to)) continue;
    if (!(from <= date && date <= to)) continue;
    const why = String(reason ?? "").trim();
    if (typeof start === "string" && typeof end === "string" && CFG_HHMM.test(start) && CFG_HHMM.test(end))
      windows.push({ start: rwcToMin(start), end: rwcToMin(end), reason: why });
    else wholeDay ??= { reason: why };
  }
  return { wholeDay, windows };
}

/** The window a visit of `mins` starting at `startMin` runs into, if any. The same overlap the slot list uses. */
export const rwcWindowHit = <W extends { start: number; end: number }>(
  windows: W[],
  startMin: number,
  mins: number,
): W | null => windows.find((w) => w.start < startMin + mins && w.end > startMin) ?? null;

/* ---------- Which days can be asked for ---------- */

/** Today's date at the workshop, yyyy-mm-dd. */
export const shopToday = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: SHOP_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/** A calendar date moved by whole days. Dates have no clock, so this is pinned to UTC and cannot slip. */
export const addDays = (ymd: string, n: number): string => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + Math.round(n))).toISOString().slice(0, 10);
};

/** A date that exists: 2026-02-31 has the right shape and is not one. */
export const isRealDate = (ymd: string): boolean => YMD.test(ymd) && addDays(ymd, 0) === ymd;

/** ISO weekday of a date, 1 = Monday to 7 = Sunday. */
export const isoWeekday = (ymd: string): number => ((new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

/** The notice period in whole days, as the calendar counts it. */
export const rwcLeadDays = (v: unknown): number => (Number.isFinite(num(v)) ? Math.max(0, Math.round(num(v))) : 1);

/** The first and last day that can be asked for today: after the notice period, for as far as the calendar reaches. */
export function rwcBookableRange(today: string, leadDays: number): { first: string; last: string } {
  const first = addDays(today, Math.max(0, Math.round(leadDays) || 0));
  return { first, last: addDays(first, RWC_HORIZON_DAYS - 1) };
}

/** Why a date cannot be asked for, or null when it can. Weekly hours and closures are checked separately. */
export function rwcDateProblem(date: string, today: string, leadDays: number): "invalid" | "too-soon" | "too-far" | null {
  if (!isRealDate(date)) return "invalid";
  const { first, last } = rwcBookableRange(today, leadDays);
  return date < first ? "too-soon" : date > last ? "too-far" : null;
}

/* ---------- What was typed ---------- */

/**
 * The preferred time as it is stored: "any", or a real 24-hour "HH:MM".
 *
 * Nothing at all means "any", because the picker is switched off until a date
 * is chosen and a switched-off field is not sent. Anything else did not come
 * from the picker, and null says to refuse it instead of storing it as typed.
 */
export const rwcCleanTime = (raw: string): string | null => {
  const t = raw.trim();
  return t === "" || t === "any" ? "any" : HHMM.test(t) ? t : null;
};

/**
 * The longest each typed field may be, in characters.
 *
 * Generous on purpose: each one fits anything a real customer types (a company
 * name filled in from the ABN register, an address picked from the
 * suggestions) and is there to stop a page of text being saved to a name. The
 * form's inputs carry the same numbers.
 */
export const RWC_FIELD_MAX = {
  firstName: 60,
  lastName: 60,
  companyName: 200,
  abn: 20,
  email: 254,
  phone: 20,
  licenceNumber: 20,
  address: 250,
  vehicleType: 120,
  vehicleTypeOther: 80,
  vehicleMake: 60,
  vehicleModel: 60,
  vin: 30,
  rego: 15,
  message: 2000,
} as const;

export type RwcCappedField = keyof typeof RWC_FIELD_MAX;

const FIELD_NAMES: Record<RwcCappedField, string> = {
  firstName: "first name",
  lastName: "last name",
  companyName: "company name",
  abn: "ABN",
  email: "email address",
  phone: "phone number",
  licenceNumber: "driver licence number",
  address: "address",
  vehicleType: "vehicle type",
  vehicleTypeOther: "vehicle type",
  vehicleMake: "vehicle make",
  vehicleModel: "vehicle model",
  vin: "VIN",
  rego: "registration",
  message: "message",
};

/**
 * The first field that is over its limit, with what to tell the customer.
 *
 * Over-long text is refused, never cut short: half a licence number or half an
 * address saved without a word is worse than asking for it again.
 */
export function rwcTooLong(values: Partial<Record<RwcCappedField, string>>): { field: RwcCappedField; error: string } | null {
  for (const field of Object.keys(RWC_FIELD_MAX) as RwcCappedField[]) {
    const max = RWC_FIELD_MAX[field];
    if ((values[field] ?? "").length <= max) continue;
    return {
      field,
      error:
        field === "message"
          ? `Your message is too long. Please keep it to ${max.toLocaleString("en-AU")} characters or fewer, or call us to talk it through.`
          : `That ${FIELD_NAMES[field]} is too long. Please keep it to ${max} characters or fewer.`,
    };
  }
  return null;
}
