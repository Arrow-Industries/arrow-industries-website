"use client";

/**
 * Roadworthy booking request form — submits to the shared Supabase bookings
 * table where the Arrow dashboard team confirms a time. Inspection types
 * (and prices, when enabled) come from the dashboard's price list.
 */

import { useActionState, useEffect, useRef, useState } from "react";
import { CalendarCheck, ChevronDown, Clock, FileText, ImagePlus, Paperclip, X } from "lucide-react";
import { AxleDiagram } from "@/components/AxleDiagram";
import { Button } from "@/components/Button";
import { Field, FormFault, SubmitButton, SuccessCard } from "@/components/FormParts";
import { DateCalendar } from "@/components/DateCalendar";
import { submitRoadworthyBooking } from "@/lib/roadworthy-action";
import { submitKeepingAnswers } from "@/lib/submit-form";
import { getRwcDays, getRwcSlots, type RwcDay, type RwcSlotResult } from "@/lib/roadworthy-slots";
import type { RwcVehicleType } from "@/lib/roadworthy";
import { RWC_FIELD_MAX, RWC_HORIZON_DAYS, rwcKindOf } from "@/lib/roadworthy-rules";
import { site } from "@/data/site";

// What customers are told to allow on the day.
const INSPECTION_TIME = "60–120 minutes";

const inputBase = "field";
const labelBase = "field-label";

// This form worked the Vercel limit out first and capped itself; the shared
// module now carries those numbers so the other forms can't disagree.
import {
  SHRINK_ABOVE,
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  formatBytes,
  shrinkImage as shrinkPhoto,
} from "@/lib/upload-limits";

/** The open days ahead when the live schedule can't be reached: no counts. */
function fallbackDays(minDate: string, openDays: number[]): RwcDay[] {
  const out: RwcDay[] = [];
  const d = new Date(`${minDate}T12:00:00Z`);
  for (let i = 0; i < RWC_HORIZON_DAYS; i++) {
    const isoDay = ((d.getUTCDay() + 6) % 7) + 1;
    if (openDays.includes(isoDay)) out.push({ date: d.toISOString().slice(0, 10), free: -1 });
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}


// Device-local "remember me" for repeat customers. Contact fields only.
const SAVED_KEY = "arrow.rwc.customer";
const REMEMBER_FIELDS = [
  "firstName",
  "lastName",
  "companyName",
  "abn",
  "email",
  "phone",
  "licenceNumber",
  "address",
] as const;

export function RoadworthyBookingForm({
  truckTypes,
  trailerTypes,
  axlePrices,
  defectPrice,
  minDate,
  openDays,
  openDaysLabel,
}: {
  truckTypes: RwcVehicleType[];
  trailerTypes: RwcVehicleType[];
  /** Price per axle count — null hides prices from customers. */
  axlePrices: Record<string, number> | null;
  /** Flat defect clearance certificate price — null hides it. */
  defectPrice: number | null;
  /** Earliest selectable preferred date (yyyy-mm-dd). */
  minDate: string;
  /** ISO weekdays (1 = Monday) the workshop takes inspections on. */
  openDays: number[];
  /** e.g. "Monday to Friday" — shown as the date hint. */
  openDaysLabel: string;
}) {
  const [state, formAction, isPending] = useActionState(submitRoadworthyBooking, null);
  // Repeat customers: remember their CONTACT details on this device only (not
  // vehicle details — every booking is a different vehicle). Nothing about the
  // customer leaves their browser; this adds no server-side storage.
  const [remember, setRemember] = useState(false);
  const [hasSaved, setHasSaved] = useState(false);
  const pendingSave = useRef<Record<string, string> | null>(null);
  const [service, setService] = useState<"rwc" | "defect">("rwc");
  const [inspectionRound, setInspectionRound] = useState<"first" | "second">("first");
  // What is being booked. A defect clearance is never a 2nd inspection, even
  // when that answer is still held from before the customer switched to it.
  const kind = rwcKindOf(service, inspectionRound);
  const [company, setCompany] = useState("");
  const [abn, setAbn] = useState("");
  const [abnCheck, setAbnCheck] = useState<{ state: "idle" | "checking" | "ok" | "invalid" | "nomatch"; name?: string; gst?: boolean }>({ state: "idle" });
  const [vehicleType, setVehicleType] = useState("");
  const [axles, setAxles] = useState("");
  const [address, setAddress] = useState("");
  const [addrSuggestions, setAddrSuggestions] = useState<string[]>([]);
  const [addrOpen, setAddrOpen] = useState(false);
  const addrPicked = useRef(false);
  const [prefDate, setPrefDate] = useState("");
  // The days on offer, read live from the workshop schedule on arrival.
  const [dayList, setDayList] = useState<RwcDay[] | null>(null);
  const [slots, setSlots] = useState<RwcSlotResult | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [shrinking, setShrinking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const [complete, setComplete] = useState(false);
  // Price only appears once every mandatory field is filled — so no single
  // field obviously drives it.
  const recomputeComplete = () => setComplete(!!formRef.current?.checkValidity());

  // Snapshot the contact fields on submit so we can persist them once the
  // server confirms the booking. Runs before the server action.
  function captureForSave() {
    const f = formRef.current;
    if (!f) return;
    const fd = new FormData(f);
    const snap: Record<string, string> = {};
    for (const name of REMEMBER_FIELDS) snap[name] = String(fd.get(name) ?? "");
    pendingSave.current = snap;
  }

  /** Clear the remembered details and blank the contact fields. */
  function forgetSaved() {
    try {
      localStorage.removeItem(SAVED_KEY);
    } catch {
      /* storage may be unavailable (private mode) */
    }
    setHasSaved(false);
    setRemember(false);
    setCompany("");
    setAbn("");
    addrPicked.current = true;
    setAddress("");
    const f = formRef.current;
    if (f) {
      for (const name of ["firstName", "lastName", "email", "phone", "licenceNumber"]) {
        const el = f.elements.namedItem(name) as HTMLInputElement | null;
        if (el) el.value = "";
      }
    }
    recomputeComplete();
  }
  const selectedType = [...truckTypes, ...trailerTypes].find((t) => t.label === vehicleType);
  // Which side of the list the chosen type sits on — it decides the drawing.
  const vehicleKind: "truck" | "trailer" | null = !vehicleType
    ? null
    : vehicleType === "__other_trailer" || trailerTypes.some((t) => t.label === vehicleType)
      ? "trailer"
      : "truck";

  function syncFileInput(next: File[]) {
    // Replace the underlying <input> file list so FormData picks up the
    // current selection (including after individual removals).
    if (!fileInputRef.current) return;
    const dt = new DataTransfer();
    next.forEach((f) => dt.items.add(f));
    fileInputRef.current.files = dt.files;
  }

  async function addFiles(list: FileList | File[] | null) {
    if (!list || list.length === 0) return;
    // Photos, and the paperwork that comes with a vehicle: a defect notice,
    // an earlier inspection report, rego papers.
    const incoming = Array.from(list).filter(
      (f) =>
        f.type.startsWith("image/") ||
        f.type === "application/pdf" ||
        /\.(jpe?g|png|gif|webp|heic|heif|bmp|tiff?|pdf|docx?)$/i.test(f.name),
    );
    if (incoming.length === 0) {
      setFileError("Please add photos, PDFs or Word documents.");
      return;
    }
    const skipped = Array.from(list).filter((f) => !incoming.includes(f)).map((f) => f.name);
    setFileError(skipped.length ? `${skipped.join(", ")} wasn't added — photos, PDFs and Word documents only.` : null);
    setShrinking(true);
    const accepted: File[] = [];
    const rejected: string[] = [];
    let total = files.reduce((n, f) => n + f.size, 0);
    for (const f of incoming) {
      // Compress everything beyond thumbnail size so uploads stay small
      // enough for mobile connections and the server's request cap.
      const ready = f.size > SHRINK_ABOVE ? await shrinkPhoto(f) : f;
      if (ready.size > MAX_FILE_BYTES || total + ready.size > MAX_TOTAL_BYTES) {
        rejected.push(f.name);
        continue;
      }
      total += ready.size;
      accepted.push(ready);
    }
    setShrinking(false);
    if (rejected.length) {
      setFileError(
        `${rejected.join(", ")} couldn't be added — files are capped at about 3.5MB combined so they upload reliably. Try fewer or smaller files.`,
      );
    }
    if (accepted.length) {
      const next = [...files, ...accepted];
      setFiles(next);
      syncFileInput(next);
    }
  }

  function removeFile(index: number) {
    const next = files.filter((_, i) => i !== index);
    setFiles(next);
    syncFileInput(next);
    setFileError(null);
  }

  // Validate the ABN against the ABR as they type — a gentle confirm, never a
  // hard gate (the server-side checksum stays the real requirement).
  useEffect(() => {
    const digits = abn.replace(/\D/g, "");
    if (digits.length !== 11) { setAbnCheck({ state: "idle" }); return; }
    let live = true;
    setAbnCheck({ state: "checking" });
    const t = setTimeout(() => {
      fetch(`/api/abn?abn=${digits}`)
        .then((r) => r.json())
        .then((d) => {
          if (!live) return;
          if (d.configured === false) { setAbnCheck({ state: "idle" }); return; }
          if (d.valid === false) { setAbnCheck({ state: "invalid" }); return; }
          if (d.details?.entityName) {
            setAbnCheck({ state: "ok", name: d.details.entityName, gst: d.details.gstRegistered ?? undefined });
            // Fill the company name if they left it blank.
            setCompany((c) => (c.trim() ? c : d.details.entityName));
          } else setAbnCheck({ state: "nomatch" });
        })
        .catch(() => { if (live) setAbnCheck({ state: "idle" }); });
    }, 500);
    return () => { live = false; clearTimeout(t); };
  }, [abn]);

  // On load, prefill the contact fields from a previous booking on this device.
  useEffect(() => {
    let saved: Record<string, string> | null = null;
    try {
      const raw = localStorage.getItem(SAVED_KEY);
      if (raw) saved = JSON.parse(raw) as Record<string, string>;
    } catch {
      /* corrupt/blocked storage — ignore */
    }
    if (!saved) return;
    setHasSaved(true);
    setRemember(true);
    if (saved.companyName) setCompany(saved.companyName);
    if (saved.abn) setAbn(saved.abn);
    if (saved.address) {
      addrPicked.current = true; // don't pop the autocomplete for prefilled text
      setAddress(saved.address);
    }
    const f = formRef.current;
    if (f) {
      for (const name of ["firstName", "lastName", "email", "phone", "licenceNumber"]) {
        const el = f.elements.namedItem(name) as HTMLInputElement | null;
        if (el && saved[name]) el.value = saved[name];
      }
    }
    recomputeComplete();
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (state && !state.ok) {
      const target = state.field ? document.getElementById(state.field) : errorRef.current;
      target?.focus();
    }
    // Success replaces the form — bring the confirmation into view so mobile
    // users aren't left staring at where the bottom of the form used to be.
    if (state?.ok) {
      // Persist (or clear) the contact details for next time, per the checkbox.
      try {
        if (remember && pendingSave.current) {
          localStorage.setItem(SAVED_KEY, JSON.stringify(pendingSave.current));
        } else if (!remember) {
          localStorage.removeItem(SAVED_KEY);
        }
      } catch {
        /* storage unavailable — non-fatal */
      }
    }
  }, [state, remember]);

  // Address suggestions (Google Places via our proxy) — confirms the
  // residential address as it's typed. Silently absent when not configured.
  useEffect(() => {
    if (addrPicked.current) { addrPicked.current = false; return; }
    const q = address.trim();
    if (q.length < 4) { setAddrSuggestions([]); setAddrOpen(false); return; }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/places/autocomplete?q=${encodeURIComponent(q)}`).then((r) => r.json());
        const list: string[] = (res?.suggestions ?? []).map((x: { text: string }) => x.text);
        setAddrSuggestions(list);
        setAddrOpen(list.length > 0);
      } catch {
        setAddrSuggestions([]);
        setAddrOpen(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [address]);

  // Controlled fields update outside form input events.
  useEffect(() => {
    recomputeComplete();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicleType, axles, prefDate, address]);

  // Load the days on offer. If the schedule can't be reached, still list the
  // open weekdays so a booking can be requested; staff confirm the time. Read
  // again when the kind changes: a short job fits where a full inspection
  // does not, so the free counts differ.
  useEffect(() => {
    let live = true;
    getRwcDays(kind)
      .then((d) => {
        if (live) setDayList(d.length ? d : fallbackDays(minDate, openDays));
      })
      .catch(() => {
        if (live) setDayList(fallbackDays(minDate, openDays));
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  // Refresh the free time slots whenever the preferred date changes, or the
  // kind does: the times are cut at the length of what is being booked.
  useEffect(() => {
    if (!prefDate) {
      setSlots(null);
      return;
    }
    let live = true;
    setSlotsLoading(true);
    getRwcSlots(prefDate, kind)
      .then((s) => {
        if (live) setSlots(s);
      })
      .catch(() => {
        if (live) setSlots({ closed: false, slots: [] });
      })
      .finally(() => {
        if (live) setSlotsLoading(false);
      });
    return () => {
      live = false;
    };
  }, [prefDate, kind]);

  if (state?.ok) {
    return (
      <SuccessCard>
        <h3 className="mt-5 font-display text-2xl font-semibold text-bone">
          Booking request received.
        </h3>
        <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-mute sm:text-base">
          Your time isn&rsquo;t locked in just yet — our team will check the
          schedule and confirm your inspection by email or phone, usually
          within the same business day.
        </p>
        <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-mute">
          Once confirmed, <strong className="text-bone">bring the vehicle to the
          workshop 15 minutes before your inspection time</strong>. Vehicles
          that arrive late may have their booking cancelled. Please arrive
          close to that time rather than well ahead, so vehicles aren&rsquo;t
          left waiting outside the workshop.
        </p>
        <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-mute">
          Need it sooner? Call us on{" "}
          <a href={site.phoneHref} className="text-accent-text hover:underline">
            {site.phone}
          </a>
          .
        </p>
      </SuccessCard>
    );
  }

  return (
    <FormFault state={state}>
    <form ref={formRef} action={formAction} className="grid gap-5" noValidate onSubmit={(e) => { captureForSave(); submitKeepingAnswers(e, formAction); }} onInput={recomputeComplete} onChange={recomputeComplete}>
      {/* Honeypot — must remain empty. Hidden from real users + assistive tech. */}
      <div aria-hidden="true" className="pointer-events-none absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="rwc-website">Website (leave blank)</label>
        <input id="rwc-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <input type="hidden" name="service" value={service} />
      <div className="form-part first">
        <h3>
          <small>1</small> What you need
        </h3>
      </div>
      <fieldset>
        <legend className="field-label mb-2">What do you need?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["rwc", "Roadworthy inspection", "Heavy vehicle roadworthy certificate (RWC) inspection."],
              ["defect", "Defect clearance certificate", "Heavy Vehicle Defect Clearance Certificate — clear an issued defect notice."],
            ] as const
          ).map(([value, title, desc]) => (
            <button
              key={value}
              type="button"
              onClick={() => setService(value)}
              aria-pressed={service === value}
              className={`rounded-[8px] border px-4 py-3 text-left transition-colors ${
                service === value
                  ? "border-accent bg-accent/10"
                  : "border-line-soft bg-ink-2 hover:border-line"
              }`}
            >
              <span className="block text-[0.9375rem] font-semibold text-bone">{title}</span>
              <span className="mt-1 block text-[0.8125rem] leading-relaxed text-mute">{desc}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {/* Sent from the kind, not the button last pressed: the buttons are
          hidden for a defect clearance, and a "2nd inspection" chosen before
          switching used to be sent with it. */}
      <input type="hidden" name="inspectionRound" value={kind === "second" ? "second" : "first"} />
      {service === "rwc" && (
        <fieldset>
          <legend className="field-label mb-2">Is this a re-inspection?</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["first", "1st inspection", "Your vehicle's roadworthy inspection."],
                ["second", "2nd inspection", "Re-inspection after a failed check — bring your original report. Free if it is within 14 days of your first inspection with us; we confirm when we approve it."],
              ] as const
            ).map(([value, title, desc]) => (
              <button
                key={value}
                type="button"
                onClick={() => setInspectionRound(value)}
                aria-pressed={inspectionRound === value}
                className={`rounded-[8px] border px-4 py-3 text-left transition-colors ${
                  inspectionRound === value ? "border-accent bg-accent/10" : "border-line-soft bg-ink-2 hover:border-line"
                }`}
              >
                <span className="block text-[0.9375rem] font-semibold text-bone">{title}</span>
                <span className="mt-1 block text-[0.8125rem] leading-relaxed text-mute">{desc}</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <div className="form-part">
        <h3>
          <small>2</small> Your details
        </h3>
        <p>Your driver licence number and residential address are needed for the inspection paperwork and the invoice, so we ask for them with the booking.</p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="First name" name="firstName" required>
          <input id="firstName" name="firstName" type="text" required maxLength={RWC_FIELD_MAX.firstName} autoComplete="given-name" className={inputBase} />
        </Field>
        <Field label="Last name" name="lastName" required>
          <input id="lastName" name="lastName" type="text" required maxLength={RWC_FIELD_MAX.lastName} autoComplete="family-name" className={inputBase} />
        </Field>
        <Field label="ABN" name="abn" optional={false} hint="Required when booking as a company — goes on the invoice.">
          <input id="abn" name="abn" type="text" inputMode="numeric" placeholder="11 digits" maxLength={RWC_FIELD_MAX.abn} value={abn} onChange={(e) => setAbn(e.target.value)} className={inputBase} />
          {abnCheck.state === "checking" ? (
            <p className="mt-1 text-[0.8125rem] text-mute">Checking the ABN…</p>
          ) : abnCheck.state === "ok" ? (
            <p className="mt-1 text-[0.8125rem] font-medium text-emerald-700">✓ {abnCheck.name}{abnCheck.gst === false ? " · not GST registered" : ""}</p>
          ) : abnCheck.state === "invalid" ? (
            <p className="mt-1 text-[0.8125rem] font-medium text-amber-700">That ABN doesn&rsquo;t look right — please check the 11 digits.</p>
          ) : abnCheck.state === "nomatch" ? (
            <p className="mt-1 text-[0.8125rem] font-medium text-amber-700">We couldn&rsquo;t find that ABN on the register — double-check it.</p>
          ) : null}
        </Field>
        <Field label="Company name" name="companyName" hint="Auto-filled from your ABN — edit if needed.">
          <input id="companyName" name="companyName" type="text" maxLength={RWC_FIELD_MAX.companyName} value={company} onChange={(e) => setCompany(e.target.value)} autoComplete="organization" className={inputBase} />
        </Field>
        <Field label="Email" name="email" required hint="Your confirmation goes here.">
          <input id="email" name="email" type="email" required maxLength={RWC_FIELD_MAX.email} autoComplete="email" className={inputBase} />
        </Field>
        <Field label="Phone" name="phone" required hint="Australian mobile — saved as +61.">
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-mute">+61</span>
            <input id="phone" name="phone" type="tel" required maxLength={RWC_FIELD_MAX.phone} autoComplete="tel" inputMode="tel" placeholder="412 345 678" className={inputBase + " pl-12"} />
          </div>
        </Field>
        <Field label="Driver licence number" name="licenceNumber" required hint="Goes on the inspection paperwork.">
          <input id="licenceNumber" name="licenceNumber" type="text" required autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="As printed on your licence" maxLength={RWC_FIELD_MAX.licenceNumber} className={inputBase} />
        </Field>
        <Field label="Residential address" name="address" required hint="As shown on your driver licence. Goes on the inspection paperwork and the invoice.">
          <div className="relative">
            <input
              id="address"
              name="address"
              aria-describedby="address-hint"
              type="text"
              required
              maxLength={RWC_FIELD_MAX.address}
              autoComplete="street-address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              onBlur={() => setTimeout(() => setAddrOpen(false), 150)}
              placeholder="Start typing your address…"
              className={inputBase}
            />
            {addrOpen && addrSuggestions.length > 0 && (
              <ul className="absolute z-20 mt-1 w-full menu-pop overflow-hidden rounded-sm border border-line bg-ink-2 shadow-[var(--shadow-float)]">
                {addrSuggestions.map((sug) => (
                  <li key={sug}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        addrPicked.current = true;
                        setAddress(sug);
                        setAddrOpen(false);
                      }}
                      className="block min-h-11 w-full px-4 py-3 text-left text-sm text-bone hover:bg-ink-3"
                    >
                      {sug}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Field>
      </div>

      <div className="form-part">
        <h3>
          <small>3</small> The vehicle
        </h3>
      </div>
      <Field
        label="Vehicle type"
        name="vehicleType"
        required
        hint={
          vehicleType.startsWith("__other")
            ? "Type the vehicle type below."
            : selectedType?.desc || "Pick the closest match — it helps us allow the right time."
        }
      >
        <div className="relative">
          <select
            id="vehicleType"
            name="vehicleType"
            required
            value={vehicleType}
            onChange={(e) => setVehicleType(e.target.value)}
            className={inputBase + " appearance-none pr-10"}
          >
            <option value="" disabled>
              Select vehicle type…
            </option>
            <optgroup label="Trucks & heavy vehicles">
              {truckTypes.map((t) => (
                <option key={t.label} value={t.label}>{t.label}</option>
              ))}
              <option value="__other_truck">Other truck / heavy vehicle…</option>
            </optgroup>
            <optgroup label="Trailers">
              {trailerTypes.map((t) => (
                <option key={t.label} value={t.label}>{t.label}</option>
              ))}
              <option value="__other_trailer">Other trailer…</option>
            </optgroup>
          </select>
          <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" aria-hidden />
        </div>
      </Field>

      {vehicleType.startsWith("__other") && (
        <Field label="Tell us the vehicle type" name="vehicleTypeOther" required>
          <input
            id="vehicleTypeOther"
            name="vehicleTypeOther"
            type="text"
            required
            maxLength={RWC_FIELD_MAX.vehicleTypeOther}
            autoFocus
            placeholder={vehicleType === "__other_trailer" ? "e.g. Extendable trailer" : "e.g. Tilt tray"}
            className={inputBase}
          />
        </Field>
      )}

      <Field
        label="Number of axles"
        name="axles"
        required
        hint={`Allow ${INSPECTION_TIME} for the inspection.`}
      >
        <div className="relative sm:max-w-[calc(50%-0.625rem)]">
          <select
            id="axles"
            name="axles"
            required
            value={axles}
            onChange={(e) => setAxles(e.target.value)}
            className={inputBase + " appearance-none pr-10"}
          >
            <option value="" disabled>
              Select…
            </option>
            {[2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" aria-hidden />
        </div>
      </Field>
      {vehicleKind && axles && <AxleDiagram kind={vehicleKind} type={vehicleType} axles={Number(axles)} />}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Vehicle make" name="vehicleMake" required>
          <input id="vehicleMake" name="vehicleMake" type="text" required autoComplete="off" maxLength={RWC_FIELD_MAX.vehicleMake} placeholder="e.g. Kenworth" className={inputBase} />
        </Field>
        <Field label="Vehicle model" name="vehicleModel" required>
          <input id="vehicleModel" name="vehicleModel" type="text" required autoComplete="off" maxLength={RWC_FIELD_MAX.vehicleModel} placeholder="e.g. T410" className={inputBase} />
        </Field>
        <Field label="Build year" name="vehicleYear" required>
          <input id="vehicleYear" name="vehicleYear" type="text" required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" placeholder="e.g. 2019" className={inputBase} />
        </Field>
        <Field label="VIN" name="vin" required hint="On the compliance / build plate.">
          <input id="vin" name="vin" type="text" required autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={RWC_FIELD_MAX.vin} placeholder="17 characters" className={inputBase + " uppercase"} />
        </Field>
        <Field label="Registration (rego)" name="rego" hint="Leave blank if unregistered.">
          <input id="rego" name="rego" type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={RWC_FIELD_MAX.rego} placeholder="e.g. ABC 123" className={inputBase + " uppercase"} />
        </Field>
      </div>

      <div className="form-part">
        <h3>
          <small>4</small> When
        </h3>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label="Preferred date"
          name="preferredDate"
          required
          hint={dayList ? `Inspections run ${openDaysLabel}, by appointment.` : "Checking the schedule…"}
        >
          <DateCalendar id="preferredDate" name="preferredDate" required value={prefDate} onChange={setPrefDate} days={dayList} />
        </Field>
        <Field
          label="Preferred time"
          name="preferredTime"
          hint={
            !prefDate
              ? "Pick a date to see the available times."
              : slotsLoading
                ? "Checking the schedule…"
                : slots?.closed
                  ? `We're closed that day${slots.closedReason ? ` (${slots.closedReason})` : ""} — please pick another date.`
                  : slots && slots.slots.length === 0
                    ? "That day is fully booked — please pick another date, or choose Any time and we'll try to fit you in."
                    : "Live availability from our workshop schedule."
          }
        >
          <div className="relative">
            <select id="preferredTime" name="preferredTime" defaultValue="any" disabled={!prefDate || slotsLoading || slots?.closed} className={inputBase + " appearance-none pr-10 disabled:opacity-60"}>
              <option value="any">Any time</option>
              {(slots?.slots ?? []).map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" aria-hidden />
          </div>
        </Field>
      </div>

      <div className="flex items-start gap-3 rounded-sm border border-accent/40 bg-accent/10 px-4 py-3 text-sm leading-relaxed text-bone">
        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
        <p>
          <strong>Bring the vehicle to the workshop 15 minutes before your inspection time.</strong>{" "}
          Vehicles that arrive late may have their booking cancelled.
          <span className="mt-1 block text-[0.8125rem] text-mute">
            Please arrive close to that time rather than well ahead, so
            vehicles aren&rsquo;t left waiting outside the workshop.
          </span>
        </p>
      </div>

      <div className="form-part">
        <h3>
          <small>5</small> Anything else
        </h3>
      </div>
      <Field label="Anything we should know?" name="message" optional>
        <textarea id="message" name="message" rows={3} maxLength={RWC_FIELD_MAX.message} placeholder="e.g. failed items from a previous inspection, fleet booking, access notes…" className={inputBase + " resize-none"} />
      </Field>

      <Field
        label="Photos and documents"
        name="photos"
        hint="Photos of the vehicle or a defect, a defect notice, an earlier inspection report or rego papers all help us prepare. Big photos are shrunk automatically."
      >
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void addFiles(e.dataTransfer.files);
            }}
            className={`flex w-full flex-col items-center gap-2 rounded-[8px] border border-dashed px-4 py-6 text-sm transition-colors ${
              dragging
                ? "border-accent bg-accent/10 text-bone"
                : "border-line bg-ink-2 text-bone hover:border-bone"
            }`}
          >
            <Paperclip className="h-5 w-5 text-accent" aria-hidden />
            <span className="font-medium">
              {shrinking
                ? "Preparing files…"
                : files.length > 0
                  ? `${files.length} file${files.length === 1 ? "" : "s"} added — add more`
                  : "Add photos or documents"}
            </span>
            <span className="text-[0.8125rem] text-mute">Click to choose, or drag &amp; drop — photos, PDFs and Word documents.</span>
          </button>
          <input
            ref={fileInputRef}
            id="photos"
            name="photos"
            type="file"
            multiple
            accept="image/*,application/pdf,.pdf,.doc,.docx"
            className="sr-only"
            onChange={(e) => addFiles(e.target.files)}
          />

          {files.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {files.map((f, i) => (
                <li
                  key={`${f.name}-${i}`}
                  className="flex items-center justify-between gap-3 rounded-sm border border-line-soft bg-ink-2 px-3 py-2 text-sm text-bone"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {f.type.startsWith("image/") ? (
                      <ImagePlus className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                    ) : (
                      <FileText className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                    )}
                    <span className="truncate">{f.name}</span>
                    <span className="shrink-0 text-[0.8125rem] text-mute">{formatBytes(f.size)}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => removeFile(i)}
                    aria-label={`Remove ${f.name}`}
                    className="-my-2 -mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-mute hover:bg-ink-3 hover:text-bone"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {fileError && (
            <p className="text-[0.8125rem] text-accent-text" role="alert">
              {fileError}
            </p>
          )}
        </div>
      </Field>

      {state && !state.ok && (
        <p ref={errorRef} tabIndex={-1} role="alert" className="rounded-sm border border-accent/50 bg-accent/10 px-4 py-3 text-sm text-accent-text focus:outline-none">
          {state.error}
        </p>
      )}

      {complete && kind === "defect" && defectPrice != null && (
        <div className="rounded-sm border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-bone">
          Defect clearance certificate: <strong>${defectPrice} + GST</strong> per certificate · allow {INSPECTION_TIME} on the day.
          <span className="mt-1 block text-[0.8125rem] text-mute">
            Pricing is confirmed when we confirm your booking and inspect the vehicle.
          </span>
        </div>
      )}
      {/* A 2nd inspection is never shown the full price. Like the prices, the
          line only appears while the dashboard has prices switched on. */}
      {complete && kind === "second" && axlePrices && (
        <div className="rounded-sm border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-bone">
          2nd inspection: <strong>free if it is within 14 days of your first inspection</strong>; we confirm when we approve it.
        </div>
      )}
      {complete && kind === "rwc" && axlePrices && axles && axlePrices[axles] != null && (
        <div className="rounded-sm border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-bone">
          Estimated inspection price: <strong>${axlePrices[axles]} + GST</strong> · allow {INSPECTION_TIME} on the day.
          <span className="mt-1 block text-[0.8125rem] text-mute">
            Pricing is confirmed when we confirm your booking and inspect the vehicle.
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-mute">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            className="h-4 w-4 shrink-0 accent-accent"
          />
          Remember my details on this device for next time
        </label>
        {hasSaved && (
          <button
            type="button"
            onClick={forgetSaved}
            className="inline-flex min-h-11 items-center text-[0.8125rem] text-mute underline underline-offset-2 hover:text-bone"
          >
            Not you? Clear saved details
          </button>
        )}
      </div>
      <p className="-mt-2 text-[0.8125rem] text-mute/80">
        Only your contact details are saved, and only in this browser — never
        the vehicle. Not stored on our servers.
      </p>

      <div className="flex flex-wrap items-center gap-4">
        <SubmitButton pending={isPending}>
          <CalendarCheck className="h-4 w-4" aria-hidden />
          Request booking
        </SubmitButton>
        <p className="text-[0.8125rem] leading-relaxed text-mute">
          We&rsquo;ll confirm your time by email or phone — nothing is locked
          in until you hear from us.
        </p>
      </div>
    </form>
    </FormFault>
  );
}
