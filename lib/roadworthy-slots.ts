"use server";

/**
 * Live availability for the roadworthy booking form. getRwcDays lists the
 * coming days the workshop is open with how many times are still free on
 * each; getRwcSlots returns, for a chosen date, the workshop's slots (from
 * that weekday's configured hours) that aren't already taken by confirmed
 * bookings. Closed days (weekly hours
 * or a closure like a public holiday) return closed: true. Best-effort: if
 * Supabase isn't reachable, default hours are offered and staff sort out
 * clashes at approval time.
 */

import { getSupabaseAdmin } from "@/lib/supabase/admin";
import {
  RWC_HORIZON_DAYS as HORIZON_DAYS, asRwcKind, rwcBookableRange, rwcClosuresOn, rwcDurations, rwcKindMins, rwcLeadDays,
  type RwcKind,
} from "@/lib/roadworthy-rules";

export interface RwcSlot {
  /** 24h "HH:MM" — stored as the preferred time. */
  value: string;
  /** "9:00 am" — shown in the picker. */
  label: string;
}

/** A day the workshop is open, for the date picker. */
export interface RwcDay {
  /** "yyyy-mm-dd" in Melbourne. */
  date: string;
  /** Times still free that day — 0 means fully booked. */
  free: number;
}

export interface RwcSlotResult {
  closed: boolean;
  /** Why the day is closed, when a closure gives a reason. */
  closedReason?: string;
  slots: RwcSlot[];
}

const MEL = "Australia/Melbourne";
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^\d{2}:\d{2}$/;

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Melbourne-local calendar date + minutes-since-midnight for a UTC ISO stamp. */
function melParts(iso: string): { date: string; minutes: number } {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: MEL, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: MEL, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  return { date, minutes: toMin(time) };
}

type Win = { start: number; end: number };
type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

/** The dashboard's roadworthy settings, or null when they can't be read. */
async function loadConfig(sb: Admin | null): Promise<Record<string, unknown> | null> {
  if (!sb) return null;
  try {
    // Read past the Storage CDN: objects are cached, so a plain download()
    // can serve the config from before staff closed a day or added a break.
    let text: string | null = null;
    const { data: signed } = await sb.storage.from("app-config").createSignedUrl("rwc-config.json", 60);
    if (signed?.signedUrl) {
      const res = await fetch(`${signed.signedUrl}&_=${Date.now()}`, { cache: "no-store" });
      if (res.ok) text = await res.text();
    }
    if (text === null) {
      const { data } = await sb.storage.from("app-config").download("rwc-config.json");
      if (data) text = await data.text();
    }
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
}

interface DayPlan {
  closed: boolean;
  closedReason?: string;
  startMin: number;
  endMin: number;
  slotMins: number;
  /** Minute windows the workshop isn't taking bookings in. */
  blocked: Win[];
}

/**
 * The workshop's hours, breaks and closures for one date. The slots are cut at
 * the length of the kind being booked: a 2nd inspection or a defect clearance
 * is a short job, and offering it only the full inspection's slots hid most of
 * the times it could have.
 */
function planDay(cfg: Record<string, unknown> | null, date: string, kind: RwcKind): DayPlan {
  const isoDay = ((new Date(date + "T12:00:00").getDay() + 6) % 7) + 1;
  let dayStart = "06:00";
  let dayEnd = "16:00";
  const slotMins = rwcKindMins(rwcDurations(cfg), kind);
  const blocked: Win[] = [];
  const plan = (closed: boolean, closedReason?: string): DayPlan => {
    const startMin = toMin(dayStart);
    return { closed, closedReason, startMin, endMin: Math.max(startMin + 60, toMin(dayEnd)), slotMins, blocked };
  };
  // No config reachable — default schedule is Mon–Fri.
  if (!cfg) return plan(![1, 2, 3, 4, 5].includes(isoDay));
  try {
    // Closures (public holidays, shutdown weeks) win outright. A closure
    // with no times shuts the whole day; with times it just blocks that
    // window. The booking action reads them through the same rule.
    const shut = rwcClosuresOn(cfg.closures, date);
    if (shut.wholeDay) return plan(true, shut.wholeDay.reason || undefined);
    blocked.push(...shut.windows);

    // Recurring block-outs (lunch, standing meetings).
    for (const b of Array.isArray(cfg.breaks) ? cfg.breaks : []) {
      if (!HHMM.test(b?.start ?? "") || !HHMM.test(b?.end ?? "")) continue;
      const days: number[] = Array.isArray(b.days) ? b.days.map(Number) : [];
      if (days.length && !days.includes(isoDay)) continue;
      blocked.push({ start: toMin(b.start), end: toMin(b.end) });
    }

    if (cfg.hours && typeof cfg.hours === "object") {
      const h = (cfg.hours as Record<string, { start?: string; end?: string } | null>)[String(isoDay)];
      if (!h || !HHMM.test(h.start ?? "") || !HHMM.test(h.end ?? "")) return plan(true);
      dayStart = h.start!;
      dayEnd = h.end!;
    } else {
      // Legacy global fields.
      const days: number[] = Array.isArray(cfg.days) && cfg.days.length ? cfg.days.map(Number) : [1, 2, 3, 4, 5];
      if (!days.includes(isoDay)) return plan(true);
      if (HHMM.test(String(cfg.dayStart ?? ""))) dayStart = String(cfg.dayStart);
      if (HHMM.test(String(cfg.dayEnd ?? ""))) dayEnd = String(cfg.dayEnd);
    }
  } catch {
    /* defaults */
  }
  return plan(false);
}

/**
 * Confirmed bookings by Melbourne date, for `days` days from `from`. Fetches
 * a generous UTC window, then files each booking under its local date.
 */
async function loadBusy(sb: Admin | null, from: string, days: number): Promise<Map<string, Win[]>> {
  const busy = new Map<string, Win[]>();
  if (!sb) return busy;
  try {
    const windowStart = new Date(`${from}T00:00:00+12:00`);
    const { data } = await sb
      .from("rwc_bookings")
      .select("scheduled_at,duration_mins,status")
      .in("status", ["confirmed", "completed"])
      .gte("scheduled_at", windowStart.toISOString())
      .lt("scheduled_at", new Date(windowStart.getTime() + (days + 1) * 24 * 3600e3).toISOString());
    for (const r of data ?? []) {
      if (!r.scheduled_at) continue;
      const p = melParts(r.scheduled_at as string);
      const list = busy.get(p.date) ?? [];
      list.push({ start: p.minutes, end: p.minutes + ((r.duration_mins as number) || 60) });
      busy.set(p.date, list);
    }
  } catch (err) {
    console.error("[roadworthy-slots] lookup failed (offering all slots):", err);
  }
  return busy;
}

/** The slots of an open day that are neither booked nor blocked. */
function freeSlots(plan: DayPlan, busy: Win[], date: string): RwcSlot[] {
  // Same-day bookings can't pick slots that have already started (30 min buffer).
  const nowMel = melParts(new Date().toISOString());
  const minStart = nowMel.date === date ? nowMel.minutes + 30 : -1;

  const slots: RwcSlot[] = [];
  for (let m = plan.startMin; m + plan.slotMins <= plan.endMin; m += plan.slotMins) {
    if (m < minStart) continue;
    if (busy.some((b) => b.start < m + plan.slotMins && b.end > m)) continue;
    if (plan.blocked.some((b) => b.start < m + plan.slotMins && b.end > m)) continue;
    const h = Math.floor(m / 60);
    const mm = m % 60;
    const h12 = ((h + 11) % 12) + 1;
    slots.push({
      value: `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`,
      label: `${h12}:${String(mm).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`,
    });
  }
  return slots;
}

const addDays = (date: string, n: number) => {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * The days a customer can ask for: every day the workshop is open over the
 * coming weeks, starting after the notice period, with the number of times
 * still free. Closed days are left out; a fully booked day comes back with
 * free: 0 so the picker can show it as taken.
 */
export async function getRwcDays(kindRaw?: unknown): Promise<RwcDay[]> {
  // Called from the browser, so the kind is whatever was sent: read, not trusted.
  const kind = asRwcKind(kindRaw);
  const sb = getSupabaseAdmin();
  const cfg = await loadConfig(sb);
  const today = melParts(new Date().toISOString()).date;
  const { first } = rwcBookableRange(today, rwcLeadDays(cfg?.leadDays));
  const busy = await loadBusy(sb, first, HORIZON_DAYS);

  const days: RwcDay[] = [];
  for (let i = 0; i < HORIZON_DAYS; i++) {
    const date = addDays(first, i);
    const plan = planDay(cfg, date, kind);
    if (plan.closed) continue;
    const free = freeSlots(plan, busy.get(date) ?? [], date).length;
    // Today with nothing left is over, not "fully booked" — leave it out.
    if (free === 0 && date === today) continue;
    days.push({ date, free });
  }
  return days;
}

export async function getRwcSlots(date: string, kindRaw?: unknown): Promise<RwcSlotResult> {
  if (!YMD.test(date)) return { closed: false, slots: [] };
  const sb = getSupabaseAdmin();
  const plan = planDay(await loadConfig(sb), date, asRwcKind(kindRaw));
  if (plan.closed) return { closed: true, closedReason: plan.closedReason, slots: [] };
  const busy = await loadBusy(sb, date, 1);
  return { closed: false, slots: freeSlots(plan, busy.get(date) ?? [], date) };
}
