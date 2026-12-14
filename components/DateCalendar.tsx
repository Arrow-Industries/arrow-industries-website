"use client";

/**
 * A date field that opens a month calendar. Only the days handed to it can be
 * picked: the rest of the month is shown greyed so the customer can see why a
 * day is not on offer (closed, already full, or too far ahead).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

export interface CalendarDay {
  /** yyyy-mm-dd */
  date: string;
  /** Times still free that day; 0 = fully booked, below 0 = not known. */
  free: number;
}

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const at = (date: string) => new Date(`${date}T12:00:00Z`);
const fmt = (date: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", ...opts }).format(at(date));
const longDay = (date: string) => fmt(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const monthOf = (date: string) => date.slice(0, 7);

/** Every date of a month (yyyy-mm), padded with nulls so it starts on Monday. */
function monthCells(month: string): (string | null)[] {
  const first = at(`${month}-01`);
  const lead = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];
}

export function DateCalendar({
  id,
  name,
  value,
  onChange,
  days,
  required,
  "aria-describedby": describedBy,
}: {
  id: string;
  name: string;
  value: string;
  onChange: (date: string) => void;
  /** The days on offer; null while they are still loading. */
  days: CalendarDay[] | null;
  required?: boolean;
  "aria-describedby"?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);

  const byDate = useMemo(() => new Map((days ?? []).map((d) => [d.date, d])), [days]);
  const months = useMemo(() => [...new Set((days ?? []).map((d) => monthOf(d.date)))], [days]);
  const firstOpen = (days ?? []).find((d) => d.free !== 0)?.date;
  const [month, setMonth] = useState("");
  const shown = months.includes(month) ? month : monthOf(value || firstOpen || months[0] || "");
  const at_ = months.indexOf(shown);

  // Open on the chosen day's month, or the first month with a day free.
  const show = () => {
    setMonth(monthOf(value || firstOpen || months[0] || ""));
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  // Put the keyboard on the chosen day, or the first day that can be picked.
  useEffect(() => {
    if (!open) return;
    const el =
      grid.current?.querySelector<HTMLButtonElement>("button[aria-pressed='true']") ??
      grid.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
    el?.focus({ preventScroll: true });
  }, [open, shown]);

  const pick = (date: string) => {
    onChange(date);
    setOpen(false);
    trigger.current?.focus();
  };

  // Arrow keys walk the days that can be picked, a day or a week at a time.
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const from = (document.activeElement as HTMLElement | null)?.dataset.date;
    if (!step || !from) return;
    e.preventDefault();
    const d = at(from);
    for (let i = 0; i < 60; i++) {
      d.setUTCDate(d.getUTCDate() + step);
      const next = d.toISOString().slice(0, 10);
      const day = byDate.get(next);
      if (!day) {
        if (!months.includes(monthOf(next))) return;
        continue;
      }
      if (day.free === 0) continue;
      if (monthOf(next) !== shown) setMonth(monthOf(next));
      requestAnimationFrame(() => grid.current?.querySelector<HTMLButtonElement>(`button[data-date="${next}"]`)?.focus());
      return;
    }
  };

  return (
    <div className="rw-cal" ref={wrap}>
      <button
        ref={trigger}
        type="button"
        id={id}
        className="field rw-cal-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-describedby={describedBy}
        disabled={!days}
        data-empty={!value}
        onClick={() => (open ? setOpen(false) : show())}
      >
        <span>{!days ? "Loading dates…" : value ? longDay(value) : "Select a date…"}</span>
        <CalendarDays aria-hidden />
      </button>
      {/* Carries the date with the form, and counts as a required field. */}
      <input
        className="rw-cal-value"
        name={name}
        value={value}
        required={required}
        onChange={() => {}}
        tabIndex={-1}
        aria-hidden
      />

      {open && days && (
        <div className="rw-cal-pop" role="dialog" aria-label="Choose a date" onKeyDown={onKey}>
          <div className="rw-cal-head">
            <button type="button" aria-label="Previous month" disabled={at_ <= 0} onClick={() => setMonth(months[at_ - 1])}>
              <ChevronLeft aria-hidden />
            </button>
            <p aria-live="polite">{shown ? fmt(`${shown}-01`, { month: "long", year: "numeric" }) : ""}</p>
            <button type="button" aria-label="Next month" disabled={at_ >= months.length - 1} onClick={() => setMonth(months[at_ + 1])}>
              <ChevronRight aria-hidden />
            </button>
          </div>
          <div className="rw-cal-week" aria-hidden>
            {WEEK.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className="rw-cal-grid" ref={grid}>
            {shown &&
              monthCells(shown).map((date, i) => {
                if (!date) return <span key={`pad-${i}`} />;
                const day = byDate.get(date);
                const full = day?.free === 0;
                const n = Number(date.slice(8));
                if (!day || full)
                  return (
                    <span key={date} className="rw-cal-off" data-full={full || undefined} title={full ? "Fully booked" : "Not available"}>
                      {n}
                      <span className="sr-only">{full ? ", fully booked" : ", not available"}</span>
                    </span>
                  );
                return (
                  <button key={date} type="button" data-date={date} aria-pressed={date === value} aria-label={longDay(date)} onClick={() => pick(date)}>
                    {n}
                  </button>
                );
              })}
          </div>
          <p className="rw-cal-key">
            <span data-k="open" /> Available <span data-k="full" /> Fully booked
          </p>
        </div>
      )}
    </div>
  );
}
