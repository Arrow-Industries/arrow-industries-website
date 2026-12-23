"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Link2, RotateCcw } from "lucide-react";
import { BuildDrawing } from "@/components/BuildDrawing";
import { OTHER, TRUCK_MAKES, modelsFor, variantsFor } from "@/data/truck-models";
import type { BuildConfig, BuildGroup, BuildOption } from "@/lib/build-options";
import { buildVisual, productOf, type Pick } from "@/lib/build-visual";
import { money, withGst, lengthMetres, pctOfBuild, readGuide, type PriceGuide } from "@/lib/price-guide";
import { SuccessTick } from "@/components/FormParts";
import { site } from "@/data/site";
import { cn } from "@/lib/utils";

/** Handed to the quote form, which reads it once on arrival. */
const BUILD_HANDOFF_KEY = "arrow.configured-build";

const WORK = ["Civil", "Quarry", "Demolition", "Construction", "Bulk haulage", "Waste", "Fleet"];

const PRODUCT_NOTE: Record<string, string> = {
  tipper: "For any make or model of truck.",
  dog: "Arrow-built, matched to your tipper.",
  semi: "Arrow-built.",
};

/** Loose comparison, so "Two-Pak" and "Two-pack" count as the same wording. */
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The quote's own wording for an option, when it says more than the name does. */
function detailOf(o: BuildOption) {
  const d = o.description?.trim();
  if (!d || d.length < 6) return null;
  const a = plain(d);
  const b = plain(o.name);
  return a === b || b.includes(a) ? null : d;
}

function Select({
  id,
  label,
  value,
  onChange,
  options,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="relative">
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="field appearance-none pr-9">
          <option value="">{placeholder}</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
          <option value={OTHER}>{OTHER}</option>
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" />
      </div>
    </div>
  );
}

/** One numbered step of the build, folding open and shut. */
function Step({
  n,
  of,
  title,
  status,
  alert,
  open,
  onToggle,
  children,
}: {
  n: number;
  /** How many steps there are in all, so each head can say "2 of 5". */
  of: number;
  title: string;
  status?: string;
  alert?: boolean;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const id = `cfg-step-${n}`;
  return (
    <section className="cfg-step" data-open={open}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className="cfg-step-head">
          <small aria-label={`Step ${n} of ${of}`}>
            {String(n).padStart(2, "0")}
            <i aria-hidden>/{String(of).padStart(2, "0")}</i>
          </small>
          <b>{title}</b>
          {status && <span className={cn("cfg-status", alert && "alert")}>{status}</span>}
          <i className="plus" aria-hidden />
        </button>
      </h3>
      <div id={id} className="cfg-fold" inert={!open}>
        <div>
          <div className="cfg-step-body">{children}</div>
        </div>
      </div>
    </section>
  );
}

type Pricing = {
  ex: number;
  gst: number;
  inc: number;
  passedOn: string[];
  later: string[];
  /** On a quote: what it came to as sent, and what the changes add or take off. */
  quoted?: { ex: number; inc: number; ref: string };
  deltaInc?: number;
};

/** A sent quote opened here to change (?quote=<token>), as the dashboard hands it back. */
interface QuoteBuild {
  token: string;
  ref: string;
  build: { categoryId: string; typeId: string; selected: string[]; customVals: Record<string, string> };
  /** Groups fixed as quoted: the body, its dimensions, anything the build decides. */
  locked: string[];
  prices: PriceGuide;
  /** What the quote comes to now, as sent. */
  quoted: { ex: number; inc: number };
  changeRequestedAt: string | null;
}
type QuoteLoad =
  | { status: "loading" }
  | { status: "ready"; quote: QuoteBuild }
  | { status: "closed"; why: string };

const CLOSED: Record<string, string> = {
  accepted: "This quote has been accepted, so it can't be changed here. Call us and we'll sort it.",
  declined: "This quote was declined. Ask your contact at Arrow for a new one.",
  "quote-expired": "This quote has expired. Ask your contact at Arrow for a current one.",
  "link-expired": "This link has expired. Ask your contact at Arrow to send it again.",
  "no-build": "This quote wasn't built in the configurator, so it can't be changed here. Reply to your quote instead.",
};

/** The live price guide under the build's name. */
function PriceBlock({ pricing }: { pricing: Pricing }) {
  const list = (names: string[]) =>
    names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return (
    <div className="cfg-price" aria-live="polite">
      <p className="mlabel">{pricing.quoted ? `Your quote ${pricing.quoted.ref}` : "Price guide"}</p>
      {pricing.quoted && pricing.deltaInc !== 0 && (
        <p className="cfg-price-was">
          {money(pricing.quoted.inc)} inc GST as quoted · {pricing.deltaInc && pricing.deltaInc > 0 ? "+" : "−"}
          {money(Math.abs(pricing.deltaInc ?? 0))}
        </p>
      )}
      <p className="cfg-price-inc">
        <b>{money(pricing.inc)}</b>{" "}
        <span>{pricing.quoted ? (pricing.deltaInc ? "inc GST with your changes" : "inc GST as quoted") : "inc GST"}</span>
      </p>
      <p className="cfg-price-ex">{money(pricing.ex)} ex GST</p>
      {pricing.passedOn.length > 0 && (
        <p className="cfg-price-note">Plus {list(pricing.passedOn)}, calculated on your quote.</p>
      )}
      {pricing.later.length > 0 && (
        <p className="cfg-price-note">{list(pricing.later)} priced on your quote.</p>
      )}
    </div>
  );
}

export function Configurator({ config, prices: publicPrices = null }: { config: BuildConfig; prices?: PriceGuide | null }) {
  const router = useRouter();
  /** Set when a customer opened their sent quote here to change it. */
  const [quoteLoad, setQuoteLoad] = useState<QuoteLoad | null>(null);
  const quoteMode = quoteLoad?.status === "ready" ? quoteLoad.quote : null;
  const lockedGroups = useMemo(() => new Set(quoteMode?.locked ?? []), [quoteMode]);
  // Their own quote's prices show whether or not the public guide is on.
  const prices = quoteMode ? quoteMode.prices : publicPrices;

  const optionIndex = useMemo(() => {
    const index = new Map<string, { group: BuildGroup; option: BuildOption }>();
    for (const group of config.groups)
      for (const option of group.options) index.set(option.id, { group, option });
    return index;
  }, [config]);

  const appliesTo = (g: BuildGroup, categoryId: string) =>
    g.appliesTo.length === 0 || g.appliesTo.includes(categoryId);

  /** A pick can select others: type to length, length to hoist, and so on. */
  function applyAuto(base: Set<string>, trigger: string) {
    const next = new Set(base);
    const stack = [trigger];
    const seen = new Set<string>();
    while (stack.length) {
      const current = stack.pop() as string;
      if (seen.has(current)) continue;
      seen.add(current);
      for (const { group, option } of optionIndex.values()) {
        if (!option.autoFor?.includes(current)) continue;
        if (!group.multi) group.options.forEach((o) => next.delete(o.id));
        next.add(option.id);
        stack.push(option.id);
      }
    }
    return next;
  }

  /** The standard build for a type, exactly as the dashboard starts a quote. */
  function startingPoint(categoryId: string, typeId: string, base = new Set<string>()) {
    const next = applyAuto(base, typeId);
    for (const g of config.groups) {
      if (g.role !== "inclusion" || !appliesTo(g, categoryId) || !g.options.length) continue;
      if (!g.options.some((o) => next.has(o.id))) next.add(g.options[0].id);
    }
    return next;
  }

  const defaultCategory = config.categories[0];
  const defaultType =
    defaultCategory.types.find((t) => /8\s*x\s*4/i.test(t.name)) ?? defaultCategory.types[0];

  const [categoryId, setCategoryId] = useState(defaultCategory.id);
  const [typeId, setTypeId] = useState(defaultType?.id ?? "");
  const [selected, setSelected] = useState(() => startingPoint(defaultCategory.id, defaultType?.id ?? ""));
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [variant, setVariant] = useState("");
  const [otherTruck, setOtherTruck] = useState("");
  const [work, setWork] = useState(WORK[0]);
  const [reference, setReference] = useState("");
  const [openStep, setOpenStep] = useState<string | null>("start");
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState("");
  // Anything the customer is unsure about. It goes to Arrow in the written
  // summary only, never into the build the dashboard reads.
  const [unsure, setUnsure] = useState("");
  /** Sending changes on a quote: idle, sending, sent, or the error to show. */
  const [sendState, setSendState] = useState<string>("idle");
  /** The studio look. The plain line drawing is still there at ?look=line. */
  const [real, setReal] = useState(true);
  /** The last thing changed, so the drawing can point it out. */
  const [touched, setTouched] = useState<{ id: string; label: string; n: number } | null>(null);
  const touchCount = useRef(0);
  const touch = (id: string, label: string) => setTouched({ id, label, n: ++touchCount.current });

  const category = config.categories.find((c) => c.id === categoryId) ?? defaultCategory;
  const type = category.types.find((t) => t.id === typeId) ?? category.types[0];
  const product = productOf(category.name);

  const preferredType = (types: { id: string; name: string }[]) =>
    types.find((t) => /8\s*x\s*4|4-axle|3-axle$/i.test(t.name)) ?? types[0];

  function chooseCategory(id: string) {
    if (quoteMode) return; // the product is fixed on a quote
    const next = config.categories.find((c) => c.id === id);
    if (!next) return;
    const first = preferredType(next.types);
    setCategoryId(id);
    setTypeId(first?.id ?? "");
    setSelected(startingPoint(id, first?.id ?? ""));
    setTyped({});
    setTouched(null);
  }

  // Product pages link here with their product, and shared links carry a build.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setReal(q.get("look") !== "line");
    const token = q.get("quote");
    if (token) {
      setQuoteLoad({ status: "loading" });
      fetch(`/api/quote/${encodeURIComponent(token)}/build`, { cache: "no-store" })
        .then(async (res) => {
          const d = await res.json().catch(() => null);
          if (!res.ok || !d?.ok) {
            setQuoteLoad({ status: "closed", why: CLOSED[d?.state] ?? "This link isn't valid. Ask your contact at Arrow to send it again." });
            return;
          }
          const quote: QuoteBuild = { token, ref: d.ref, build: d.build, locked: d.locked ?? [], prices: readGuide(d.prices), quoted: d.quoted, changeRequestedAt: d.changeRequestedAt ?? null };
          const cat = config.categories.find((c) => c.id === quote.build.categoryId);
          if (!cat) {
            setQuoteLoad({ status: "closed", why: CLOSED["no-build"] });
            return;
          }
          setCategoryId(cat.id);
          setTypeId(quote.build.typeId);
          setSelected(new Set(quote.build.selected));
          setTyped(quote.build.customVals ?? {});
          setOpenStep(null);
          setQuoteLoad({ status: "ready", quote });
        })
        .catch(() => setQuoteLoad({ status: "closed", why: "Your quote couldn't be loaded just now. Try again in a minute." }));
      return;
    }
    const wanted = q.get("product");
    const match = config.categories.find(
      (c) => c.id === q.get("category") || (wanted && productOf(c.name) === wanted),
    );
    if (!match) return;
    const sharedType = match.types.find((t) => t.id === q.get("type"));
    const first = sharedType ?? preferredType(match.types);
    setCategoryId(match.id);
    setTypeId(first?.id ?? "");
    const next = startingPoint(match.id, first?.id ?? "");
    (q.get("add") ?? "").split(",").forEach((id) => optionIndex.has(id) && next.add(id));
    (q.get("remove") ?? "").split(",").forEach((id) => next.delete(id));
    setSelected(next);
    if (TRUCK_MAKES.some((m) => m.name === q.get("make"))) {
      setMake(q.get("make") as string);
      setModel(q.get("model") ?? "");
    }
    // Runs once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function chooseType(id: string) {
    if (quoteMode) return; // so is the chassis
    setTypeId(id);
    setSelected((prev) => startingPoint(categoryId, id, prev));
    const name = category.types.find((t) => t.id === id)?.name;
    setTouched({ id: "type", label: `${name ?? ""} chassis`.trim(), n: ++touchCount.current });
  }

  function resetToStandard() {
    if (quoteMode) {
      // On a quote, "start again" means the build as quoted.
      setSelected(new Set(quoteMode.build.selected));
      setTyped(quoteMode.build.customVals ?? {});
      setTouched(null);
      return;
    }
    setSelected(startingPoint(category.id, type?.id ?? ""));
    setTyped({});
    setTouched(null);
  }

  const visibleWith = (o: BuildOption, set: Set<string>) =>
    (!o.forTypes?.length || o.forTypes.includes(type?.id ?? "")) &&
    (!o.showWhenSelected?.length || o.showWhenSelected.some((id) => set.has(id))) &&
    !o.hideWhenSelected?.some((id) => set.has(id));

  /*
   * Where a specification has only one option on offer and nothing chosen, that
   * option is the answer: aluminium has one floor plate, so it is the floor.
   * Worked out from the selection each time rather than stored, so going back
   * to steel puts the steel choices back exactly as they were.
   */
  function expand(from: Set<string>) {
    const next = new Set(from);
    for (let pass = 0; pass < 3; pass++) {
      let grew = false;
      for (const g of config.groups) {
        if (g.multi || (g.role !== "core" && g.role !== "base") || !appliesTo(g, category.id)) continue;
        const on = g.options.filter((o) => visibleWith(o, next));
        if (on.some((o) => next.has(o.id))) continue;
        // "Custom" is always there as a way out; it doesn't make it a choice.
        const fixed = on.filter((o) => !o.custom);
        if (fixed.length === 1) {
          next.add(fixed[0].id);
          grew = true;
        }
      }
      if (!grew) break;
    }
    return next;
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const chosen = useMemo(() => expand(selected), [selected, category.id, type?.id, config]);

  const isVisible = (o: BuildOption) => visibleWith(o, chosen);

  function pick(group: BuildGroup, option: BuildOption) {
    if (lockedGroups.has(group.id)) return;
    const removing = selected.has(option.id) && (group.multi || group.role === "addon");
    touch(option.id, removing ? `Removed: ${option.name}` : `${group.name}: ${option.name}`);
    setSelected((prev) => {
      let next = new Set(prev);
      if (!prev.has(option.id)) option.excludes?.forEach((id) => next.delete(id));
      if (group.multi) {
        if (next.has(option.id)) next.delete(option.id);
        else next.add(option.id);
        return next;
      }
      // Extras can be switched off again. Core specifications always need a value.
      if (next.has(option.id) && group.role === "addon") {
        next.delete(option.id);
        return next;
      }
      group.options.forEach((o) => next.delete(o.id));
      next.add(option.id);
      next = applyAuto(next, option.id);
      return next;
    });
  }

  const inPlay = config.groups
    .filter((g) => appliesTo(g, category.id))
    .map((g) => ({ group: g, options: g.options.filter(isVisible) }))
    .filter((g) => g.options.length > 0);
  const visibleGroups = inPlay.filter(({ group }) => !group.hidden);

  const valueOf = (o: BuildOption) =>
    o.custom && typed[o.id]?.trim() ? typed[o.id].trim() : (o.description?.trim() || o.name);

  /** A specification that still needs an answer before the workshop can price it. */
  const isOpen = (g: BuildGroup, options: BuildOption[]) =>
    !g.multi && (g.role === "core" || g.role === "base" || g.mustPick) && !options.some((o) => chosen.has(o.id));

  // Trailers are Arrow's own product. Truck bodies suit any make or model.
  const isArrowTrailer = product !== "tipper";

  const truckName = isArrowTrailer
    ? ""
    : [
        make === OTHER ? otherTruck.trim() : make,
        make === OTHER ? "" : model === OTHER ? otherTruck.trim() : model,
        variant && variant !== OTHER ? variant : "",
      ]
        .filter(Boolean)
        .join(" ");

  const buildName = `${type?.name ?? ""} ${category.name}`.trim();

  // The build sheet: the same sections, labels and wording as the quote document.
  const sheet = config.sections
    .map((section) => ({
      section,
      rows: visibleGroups
        .filter(({ group }) => group.section === section.id)
        .flatMap(({ group, options }) => {
          const on = options.filter((o) => chosen.has(o.id));
          return on.length
            ? [{ group, values: on.map(valueOf), standard: group.role === "inclusion" }]
            : [];
        }),
    }))
    .filter((s) => s.rows.length > 0);

  /*
   * The price guide, totalled the way the dashboard totals a quote: the body,
   * then every chosen option in play — hidden groups included, because a
   * group decided by the build (drum brakes on a trailer) is still on the
   * quote. Registration and duty, and extras nobody has priced, are named
   * rather than counted. No body price, no total: a sum of the extras alone
   * would read as the price of the trailer.
   */
  /**
   * What an option adds ex GST in this build. A per-metre extra is its rate
   * times the bin length chosen (lib/price-guide lengthMetres) — nothing until
   * a length is. GST-free charges aren't here: see tally.
   */
  const optionPrice = (o: BuildOption, set: Set<string> = chosen, vals: Record<string, string> = typed) => {
    const each = prices?.options[o.id] ?? 0;
    const per = prices?.perMetre[o.id];
    if (!per) return each;
    const metres = lengthMetres(per, config.groups, set, vals);
    return metres == null ? 0 : Math.round(each * metres * 100) / 100;
  };
  /**
   * What the chosen options in a build add, kept in the three kinds the quote
   * keeps them in: taxable extras (ex GST), GST-free fees, and percentages of
   * the build (duty) — worked out by the caller once the taxable total is known.
   */
  function tally(set: Set<string>, vals: Record<string, string> = typed) {
    let ex = 0;
    let free = 0;
    const pcts: number[] = [];
    const passedOn: string[] = [];
    const later: string[] = [];
    for (const g of config.groups) {
      if (!appliesTo(g, category.id)) continue;
      for (const o of g.options) {
        if (!set.has(o.id) || !visibleWith(o, set)) continue;
        const pct = prices?.pctOfBuild[o.id];
        const fee = prices?.gstFree[o.id];
        if (pct) { pcts.push(pct); continue; }
        if (fee) { free += fee; continue; }
        const each = optionPrice(o, set, vals);
        if (each > 0) ex += each;
        else if (prices?.passedOn.includes(o.id)) passedOn.push(o.name.toLowerCase());
        else if (prices?.unpriced.includes(o.id)) later.push(o.name);
      }
    }
    return { ex, free, pcts, passedOn, later };
  }
  /** GST-free fees plus duty on a build whose taxable total ex GST is `taxable`. */
  const noGst = (t: { free: number; pcts: number[] }, taxable: number) =>
    t.free + t.pcts.reduce((sum, p) => sum + pctOfBuild(taxable, p), 0);
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const pricing: Pricing | null = (() => {
    const base = prices && type ? prices.types[type.id] : undefined;
    if (!prices || !base) return null;
    const now = tally(chosen);
    if (!quoteMode) {
      const taxed = withGst(base + now.ex);
      const extra = noGst(now, base + now.ex);
      return { ex: round2(taxed.ex + extra), gst: taxed.gst, inc: round2(taxed.inc + extra), passedOn: now.passedOn, later: now.later };
    }
    /*
     * On a quote, the starting point is the quote itself, not the guide: it
     * may carry a discount, a hand-priced line or registration. The guide
     * only prices the difference — GST on the taxable difference alone, and
     * duty moved by the percentage of what the taxable price moved.
     */
    const was = tally(expand(new Set(quoteMode.build.selected)), quoteMode.build.customVals ?? {});
    const delta = withGst(now.ex - was.ex);
    const deltaFree = round2(noGst(now, base + now.ex) - noGst(was, base + was.ex));
    const ex = round2(quoteMode.quoted.ex + delta.ex + deltaFree);
    const inc = round2(quoteMode.quoted.inc + delta.inc + deltaFree);
    return {
      ex, inc, gst: round2(inc - ex),
      passedOn: [], // already on the quote
      later: now.later,
      quoted: { ...quoteMode.quoted, ref: quoteMode.ref },
      deltaInc: round2(delta.inc + deltaFree),
    };
  })();

  /*
   * What's different from the quote, the way the dashboard will read it: the
   * chosen options that can be changed, and anything typed into a custom one.
   */
  const openIds = (set: Set<string>) =>
    inPlay
      .filter(({ group }) => !lockedGroups.has(group.id))
      .flatMap(({ group }) => group.options.filter((o) => set.has(o.id) && visibleWith(o, set)).map((o) => o.id))
      .sort();
  const quoteChanges = (() => {
    if (!quoteMode) return 0;
    const before = new Set(openIds(expand(new Set(quoteMode.build.selected))));
    const after = new Set(openIds(chosen));
    let n = 0;
    for (const { group } of inPlay) {
      if (lockedGroups.has(group.id)) continue;
      const was = group.options.filter((o) => before.has(o.id)).map((o) => o.id);
      const now = group.options.filter((o) => after.has(o.id)).map((o) => o.id);
      const added = now.filter((id) => !was.includes(id)).length;
      const removed = was.filter((id) => !now.includes(id)).length;
      // Disc instead of drum is one change, not an add and a remove.
      n += group.multi ? added + removed : added || removed ? 1 : 0;
      n += now.filter(
        (id) =>
          was.includes(id) &&
          optionIndex.get(id)?.option.custom &&
          (typed[id]?.trim() ?? "") !== (quoteMode.build.customVals?.[id]?.trim() ?? ""),
      ).length;
    }
    return n;
  })();

  const summary = [
    `Build: ${buildName}`,
    isArrowTrailer ? "Make: Arrow" : truckName ? `Truck: ${truckName}` : "",
    `Main work: ${work}`,
    reference.trim() ? `Your reference: ${reference.trim()}` : "",
    pricing ? `Price guide shown: ${money(pricing.inc)} inc GST (${money(pricing.ex)} ex GST)` : "",
    ...sheet.flatMap((s) => ["", s.section.title, ...s.rows.map((r) => `- ${r.group.name}: ${r.values.join(", ")}`)]),
    ...(unsure.trim() ? ["", "Not sure about / to discuss", unsure.trim()] : []),
  ]
    .filter((line, i, all) => line !== "" || (i > 0 && all[i - 1] !== ""))
    .join("\n");

  // ---------- The drawing ----------
  const picks: Pick[] = inPlay.flatMap(({ group, options }) =>
    options
      .filter((o) => chosen.has(o.id))
      .map((o) => ({
        id: o.id,
        group: group.name,
        name: o.name,
        section: group.section,
        swatch: o.swatch,
        value: typed[o.id]?.trim() || undefined,
      })),
  );
  const visual = buildVisual(product, type?.name ?? "", picks);

  const lengthGroup = inPlay.find(({ group }) => /length/i.test(group.name));
  const lengths = (lengthGroup?.options ?? [])
    .map((o) => Number(o.name.match(/\d{3,5}/)?.[0]))
    .filter((n) => Number.isFinite(n) && n > 0);
  const standardLength = product === "tipper" ? 5600 : product === "dog" ? 6300 : 8400;
  const fallbackLength = lengths.length ? Math.min(...lengths) : standardLength;
  const maxLength = lengths.length ? Math.max(...lengths) : standardLength;

  const spot =
    touched && (touched.id === "type" || visual.where[touched.id])
      ? { key: touched.id === "type" ? "type" : visual.where[touched.id], n: touched.n }
      : null;

  const mm = (n: number | null) => (n ? `${n.toLocaleString("en-AU")} mm` : "To choose");
  const readout: [string, string][] = [
    ["Length", mm(visual.length)],
    ["Height", mm(visual.height)],
    ["Width", visual.width ? mm(visual.width) : "—"],
    ["Sides", visual.wall ? `${visual.wall} mm` : "—"],
    ["Floor", visual.floor ? `${visual.floor} mm` : "—"],
    ["Body", visual.material === "aluminium" ? "Aluminium" : "Steel"],
  ];

  const openCount = visibleGroups.filter(({ group, options }) => isOpen(group, options)).length;


  function requestQuote() {
    const options = visibleGroups.flatMap(({ group, options: shown }) =>
      shown
        .filter((o) => chosen.has(o.id))
        .map((o) => ({ group: group.name, id: o.id, name: o.name, value: typed[o.id]?.trim() || undefined })),
    );
    const customVals = Object.fromEntries(
      Object.entries(typed).filter(([id, value]) => chosen.has(id) && value.trim()),
    );
    const payload = {
      enquiry: category.name,
      buildType: type?.name ?? "",
      truck: isArrowTrailer ? undefined : { make, model, variant, other: otherTruck },
      work,
      reference: reference.trim(),
      summary,
      configuration: {
        category: { id: category.id, name: category.name },
        type: { id: type?.id, name: type?.name },
        options,
        // The same shape the dashboard's quote builder saves, so a quote can
        // be started from this build with every option already chosen.
        selection: {
          categoryId: category.id,
          typeId: type?.id ?? "",
          selected: inPlay.flatMap(({ options: shown }) => shown.filter((o) => chosen.has(o.id)).map((o) => o.id)),
          customVals,
        },
      },
    };
    try {
      window.sessionStorage.setItem(BUILD_HANDOFF_KEY, JSON.stringify(payload));
    } catch {
      // Private browsing can refuse storage; the form still opens.
    }
    router.push("/request-a-quote?from=configure");
  }

  async function share() {
    const standard = startingPoint(category.id, type?.id ?? "");
    const q = new URLSearchParams({ category: category.id, type: type?.id ?? "" });
    const add = [...selected].filter((id) => !standard.has(id));
    const remove = [...standard].filter((id) => !selected.has(id));
    if (add.length) q.set("add", add.join(","));
    if (remove.length) q.set("remove", remove.join(","));
    if (!isArrowTrailer && make && make !== OTHER) q.set("make", make);
    if (!isArrowTrailer && model && model !== OTHER) q.set("model", model);
    const url = `${window.location.origin}/configure?${q.toString()}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${buildName} | Arrow Industries`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // The visitor closed the share sheet, or the browser refused the copy.
    }
  }

  const models = make && make !== OTHER ? modelsFor(make) : [];
  const variants = model && model !== OTHER ? variantsFor(make, model) : [];
  const needsTyping = make === OTHER || model === OTHER;

  /**
   * Opens a step and brings its heading to the top of the free space, clear of
   * whatever is pinned there: the truck drawing on a phone, the top bar on a
   * desktop. Without this the page stays where it was while the step above
   * folds shut, and the newly opened step ends up partly off the top.
   */
  const cfgRef = useRef<HTMLDivElement>(null);
  const stepsRef = useRef<HTMLDivElement>(null);
  const stepOrder = useRef<string[]>([]);
  const jump = useRef<string | null>(null);
  const heldAt = useRef<number | null>(null);
  const goTo = (id: string | null) => {
    jump.current = id;
    if (!id) holdPage();
    setOpenStep(id);
  };
  const toggle = (id: string) => goTo(openStep === id ? null : id);

  /**
   * Closing a step can leave the page too short for where it is scrolled to,
   * and the browser then drags everything down. It can also leave the drawing
   * card no room to stay pinned, so it slides up. Keep just enough height for
   * both to stay put. Only where the card sits beside the steps: on a phone the
   * build's title follows them, which is length enough.
   */
  function holdPage() {
    const cfg = cfgRef.current;
    const side = cfg?.querySelector<HTMLElement>(".cfg-side");
    if (!cfg || !side?.offsetHeight) return;
    const page = document.documentElement;
    const rest = page.scrollHeight - cfg.offsetHeight;
    const card = side.getBoundingClientRect().bottom - cfg.getBoundingClientRect().top;
    cfg.style.minHeight = `${Math.ceil(Math.max(window.scrollY + page.clientHeight - rest, card))}px`;
    heldAt.current = performance.now();
  }

  // Give that height back once the space it leaves is below the screen, where
  // nobody sees it go.
  useEffect(() => {
    const release = () => {
      const cfg = cfgRef.current;
      const steps = stepsRef.current;
      // The step takes half a second to fold; until then there is no space yet.
      if (heldAt.current === null || !cfg || !steps || performance.now() - heldAt.current < 700) return;
      const side = cfg.querySelector<HTMLElement>(".cfg-side");
      if (side?.offsetHeight) {
        const end = Math.max(
          steps.getBoundingClientRect().bottom,
          cfg.getBoundingClientRect().top + side.offsetHeight,
        );
        const needed = Math.max(document.documentElement.clientHeight, side.getBoundingClientRect().bottom - 1);
        if (end < needed) return;
      }
      cfg.style.minHeight = "";
      heldAt.current = null;
    };
    window.addEventListener("scroll", release, { passive: true });
    window.addEventListener("resize", release);
    return () => {
      window.removeEventListener("scroll", release);
      window.removeEventListener("resize", release);
    };
  }, []);

  useEffect(() => {
    const id = jump.current;
    jump.current = null;
    const steps = stepsRef.current;
    if (!id || id !== openStep || !steps) return;
    const step = steps.querySelectorAll<HTMLElement>(":scope > .cfg-step")[stepOrder.current.indexOf(id)];
    const head = step?.querySelector<HTMLElement>(".cfg-step-head");
    if (!step || !head) return;

    // Keyboard and screen-reader users land on the step that opened, not on
    // the button they pressed, which may now be folded away.
    if (document.activeElement !== head) head.focus({ preventScroll: true });

    // Where the heading should sit: under the pinned drawing on a phone, level
    // with the top of the drawing card on a desktop.
    const top = () => {
      const stage = document.querySelector<HTMLElement>(".cfg-stage");
      const side = document.querySelector<HTMLElement>(".cfg-side");
      const pinned = stage ? getComputedStyle(stage) : null;
      if (stage && pinned?.position === "sticky") return (parseFloat(pinned.top) || 0) + stage.offsetHeight + 12;
      return (side && parseFloat(getComputedStyle(side).top)) || 80;
    };
    const gap = () => head.getBoundingClientRect().top - top();
    const move = (by: number) => window.scrollBy({ top: by, behavior: "instant" });

    // The steps fold over half a second, so the heading keeps moving. Follow it
    // each frame and settle exactly once the fold has finished.
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const started = performance.now();
    let frame = 0;
    let settle = 0;
    const stop = () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("keydown", stop);
    };
    const tick = (now: number) => {
      if (calm || now - started > 620) return move(gap());
      move(gap() * 0.24);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // A background tab may not draw frames, so settle on a timer as well.
    settle = window.setTimeout(() => {
      cancelAnimationFrame(frame);
      move(gap());
    }, 700);
    // A finger on the screen or a key press takes over at once. The wheel is
    // left out on purpose: a trackpad keeps sending it for a moment after the
    // hand has lifted, which would cancel the move the customer just asked for.
    window.addEventListener("touchstart", stop, { passive: true });
    window.addEventListener("keydown", stop);
    return stop;
  }, [openStep]);
  const sectionSteps = config.sections
    .map((section) => ({ section, groups: visibleGroups.filter(({ group }) => group.section === section.id) }))
    .filter((s) => s.groups.length > 0);
  const stepIds = ["start", ...sectionSteps.map((s) => s.section.id), "review"];
  stepOrder.current = stepIds;
  const nextAfter = (id: string) => stepIds[stepIds.indexOf(id) + 1] ?? null;
  // One mark per step for the progress row: its name, and how many
  // specifications in it still need a choice.
  const stepMarks = [
    { id: "start", title: "Product & chassis", waiting: 0 },
    ...sectionSteps.map(({ section, groups }) => ({
      id: section.id,
      title: section.title,
      waiting: groups.filter(({ group, options }) => isOpen(group, options)).length,
    })),
    { id: "review", title: "Review your build", waiting: 0 },
  ];
  const openIndex = openStep ? stepIds.indexOf(openStep) : -1;

  async function sendChanges() {
    if (!quoteMode) return;
    setSendState("sending");
    try {
      const res = await fetch(`/api/quote/${encodeURIComponent(quoteMode.token)}/build`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          selected: inPlay.flatMap(({ options: shown }) => shown.filter((o) => chosen.has(o.id)).map((o) => o.id)),
          customVals: Object.fromEntries(Object.entries(typed).filter(([id, value]) => chosen.has(id) && value.trim())),
          note: note.trim(),
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok || !d?.ok) {
        setSendState(d?.error ?? "That didn't send. Try again, or give us a call.");
        return;
      }
      setSendState("sent");
    } catch {
      setSendState("That didn't send. Try again, or give us a call.");
    }
  }
  const sendError = !["idle", "sending", "sent"].includes(sendState) ? sendState : null;
  const backToQuote = quoteMode ? `/quote/${encodeURIComponent(quoteMode.token)}` : "/";

  const actions = quoteMode ? (
    <div className="cfg-actions">
      {sendState === "sent" ? (
        <p className="cfg-sent" role="status">
          <SuccessTick className="cfg-sent-tick" />
          <b>Changes sent.</b> We&rsquo;ll come back to you with a revised quote.
        </p>
      ) : (
        <button type="button" className="btn btn-red" disabled={!quoteChanges} onClick={() => goTo("review")}>
          {quoteChanges ? "Review and send your changes" : "Change an option to start"}{" "}
          <span className="arrow" aria-hidden>
            →
          </span>
        </button>
      )}
      <a className="btn btn-line" href={backToQuote}>
        Back to your quote
      </a>
    </div>
  ) : (
    <div className="cfg-actions">
      <button type="button" className="btn btn-red" onClick={requestQuote}>
        Request a quote{" "}
        <span className="arrow" aria-hidden>
          →
        </span>
      </button>
      <button type="button" className="btn btn-line" onClick={share}>
        {copied ? <Check className="h-4 w-4" aria-hidden /> : <Link2 className="h-4 w-4" aria-hidden />}
        {copied ? "Link copied" : "Share this build"}
      </button>
    </div>
  );

  if (quoteLoad?.status === "loading")
    return (
      <div className="card p-6 sm:p-8" role="status">
        <p className="text-sm text-mute">Opening your quote&hellip;</p>
      </div>
    );
  if (quoteLoad?.status === "closed")
    return (
      <div className="card p-6 sm:p-8">
        <h2 className="font-display text-xl font-semibold">Your quote can&rsquo;t be changed here.</h2>
        <p className="mt-2 text-sm leading-relaxed text-mute">{quoteLoad.why}</p>
        <div className="cfg-actions">
          <a className="btn btn-line" href="/configure">
            Configure a new build
          </a>
        </div>
      </div>
    );

  return (
    <>
    {quoteMode && (
      <div className="cfg-quote-banner">
        <p className="mlabel">Changing your quote {quoteMode.ref}</p>
        <p>
          Swap extras and finishes and the price updates as you go. The body, its dimensions and the chassis stay as
          quoted &mdash; for those, give us a call.
          {quoteMode.changeRequestedAt && sendState !== "sent"
            ? " You've already sent us changes on this quote; sending again replaces them."
            : ""}
        </p>
      </div>
    )}
    <div className="cfg" ref={cfgRef}>
      {/* The build, drawn as it stands */}
      <div className="cfg-side">
        <div className={cn("cfg-stage", real && "real")}>
          <div className="cfg-stage-top">
            <p className="mlabel">Your build</p>
            {/* Narrow screens only: the build's title, and the full price
                block under it, sit below the steps there. */}
            {pricing && (
              <p className="cfg-stage-price">
                {money(pricing.inc)} <span>inc GST</span>
              </p>
            )}
            <button type="button" className="cfg-reset" onClick={resetToStandard}>
              <RotateCcw aria-hidden />
              {quoteMode ? "As quoted" : "Standard build"}
            </button>
          </div>
          <BuildDrawing
            visual={visual}
            fallbackLength={fallbackLength}
            maxLength={maxLength}
            truckName={truckName}
            spot={spot}
            real={real}
            className="cfg-drawing"
          />
          {/* Says what just changed, while the drawing points to it. */}
          <p className="cfg-toast" aria-live="polite">
            {touched && (
              <span key={touched.n} data-off={!spot}>
                {touched.label}
              </span>
            )}
          </p>
          <dl className="cfg-readout">
            {readout.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd key={value} className={cn(value === "To choose" && "todo")}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="cfg-title">
          <h2 aria-live="polite">{buildName}</h2>
          <p>
            {isArrowTrailer ? "Arrow-built. " : truckName ? `${truckName}. ` : ""}
            {work} work.
          </p>
          {pricing && <PriceBlock pricing={pricing} />}
          {actions}
          <p className="cfg-fine">
            The drawing is a guide only. We confirm the final specification, compliance and pricing with you
            before any steel is cut.
          </p>
        </div>
      </div>

      {/* The choices, in the order a quote is written */}
      <div className="cfg-steps" ref={stepsRef}>
        <div className="cfg-progress">
          <div className="cfg-progress-top">
            <b aria-live="polite">
              {openIndex >= 0 ? `Step ${openIndex + 1} of ${stepIds.length}` : `${stepIds.length} steps`}
              {openIndex >= 0 && <span> · {stepMarks[openIndex].title}</span>}
            </b>
            <span className={cn("cfg-progress-left", openCount > 0 && "alert")}>
              {openCount > 0 ? `${openCount} still to choose` : "Nothing left that needs a choice"}
            </span>
          </div>
          <ol className="cfg-progress-bar">
            {stepMarks.map((m, i) => (
              <li key={m.id}>
                <button
                  type="button"
                  data-state={i === openIndex ? "open" : m.waiting ? "todo" : "set"}
                  aria-current={i === openIndex ? "step" : undefined}
                  aria-label={`Step ${i + 1} of ${stepIds.length}: ${m.title}${m.waiting ? `, ${m.waiting} to choose` : ""}`}
                  title={m.title}
                  onClick={() => goTo(m.id)}
                />
              </li>
            ))}
          </ol>
          <p className="cfg-key">
            {quoteMode
              ? "This is your quoted build. Change only what you want to."
              : "This starts as Arrow\u2019s standard build, so you only change what you want to."}{" "}
            <span className="cfg-tag alert">Choose one</span> marks the few choices we need from you. Everything else
            is optional. Not sure about something? Leave it, and tell us at the last step.
          </p>
        </div>
        <Step
          n={1}
          of={stepIds.length}
          title="Product & chassis"
          status={[type?.name, isArrowTrailer ? "Arrow" : truckName].filter(Boolean).join(" · ")}
          open={openStep === "start"}
          onToggle={() => toggle("start")}
        >
          <fieldset className="min-w-0">
            <legend className="field-label mb-2">Product</legend>
            <div className="cfg-products">
              {config.categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={c.id === category.id}
                  disabled={!!quoteMode && c.id !== category.id}
                  onClick={() => chooseCategory(c.id)}
                  className="cfg-product"
                >
                  <b>{c.name}</b>
                  <span>{PRODUCT_NOTE[productOf(c.name)]}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="min-w-0">
            <legend className="field-label mb-2">{isArrowTrailer ? "Axles" : "Chassis"}</legend>
            <div className="cfg-chips">
              {category.types.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={t.id === type?.id}
                  disabled={!!quoteMode && t.id !== type?.id}
                  onClick={() => chooseType(t.id)}
                  className="cfg-chip"
                >
                  {t.name}
                </button>
              ))}
            </div>
          </fieldset>

          {isArrowTrailer ? (
            <div>
              <p className="field-label">Trailer make</p>
              <p className="display mt-1.5 text-[1.75rem]">Arrow</p>
            </div>
          ) : (
            <fieldset className="grid min-w-0 gap-3">
              <legend className="field-label mb-1">Your truck</legend>
              <p className="text-sm text-mute">
                We build for any make or model. Choose Other if yours isn&rsquo;t listed.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select
                  id="cfg-make"
                  label="Make"
                  value={make}
                  placeholder="Select a make"
                  options={TRUCK_MAKES.map((m) => m.name)}
                  onChange={(v) => {
                    setMake(v);
                    setModel("");
                    setVariant("");
                  }}
                />
                {make && make !== OTHER && (
                  <Select
                    id="cfg-model"
                    label="Model"
                    value={model}
                    placeholder="Select a model"
                    options={models}
                    onChange={(v) => {
                      setModel(v);
                      setVariant("");
                    }}
                  />
                )}
                {variants.length > 0 && (
                  <Select
                    id="cfg-variant"
                    label="Variant"
                    value={variant}
                    placeholder="Select a variant"
                    options={variants}
                    onChange={setVariant}
                  />
                )}
                {needsTyping && (
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <label htmlFor="cfg-other" className="field-label">
                      {make === OTHER ? "Make and model" : "Model"}
                    </label>
                    <input
                      id="cfg-other"
                      value={otherTruck}
                      onChange={(e) => setOtherTruck(e.target.value)}
                      placeholder="e.g. Kenworth T410"
                      autoComplete="off"
                      maxLength={80}
                      className="field"
                    />
                  </div>
                )}
              </div>
            </fieldset>
          )}

          <fieldset className="min-w-0">
            <legend className="field-label mb-2">Main work</legend>
            <div className="cfg-chips">
              {WORK.map((w) => (
                <button key={w} type="button" aria-pressed={w === work} onClick={() => setWork(w)} className="cfg-chip">
                  {w}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="cfg-reference" className="field-label">
              Your reference
            </label>
            <input
              id="cfg-reference"
              value={reference}
              maxLength={80}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Job number, rego or site"
              className="field"
            />
          </div>

          <button type="button" className="cfg-next" onClick={() => goTo(nextAfter("start"))}>
            Next: {sectionSteps[0]?.section.title ?? "Review"} <span aria-hidden>→</span>
          </button>
        </Step>

        {sectionSteps.map(({ section, groups }, i) => {
          const count = groups.reduce((n, { options }) => n + options.filter((o) => chosen.has(o.id)).length, 0);
          const waiting = groups.filter(({ group, options }) => isOpen(group, options)).length;
          const next = nextAfter(section.id);
          const nextTitle = sectionSteps.find((s) => s.section.id === next)?.section.title ?? "Review your build";
          return (
            <Step
              key={section.id}
              n={i + 2}
              of={stepIds.length}
              title={section.title}
              status={waiting ? `${waiting} to choose` : count ? `${count} chosen` : "Optional"}
              alert={waiting > 0}
              open={openStep === section.id}
              onToggle={() => toggle(section.id)}
            >
              {groups.map(({ group, options }) => {
                const picked = options.filter((o) => chosen.has(o.id));
                const details = picked.map(detailOf).filter(Boolean);
                return (
                  <fieldset key={group.id} className="cfg-group">
                    <legend>
                      {group.name}
                      {group.role === "inclusion" && <span className="cfg-tag">Standard</span>}
                      {group.multi && group.role !== "inclusion" && <span className="cfg-tag quiet">Choose any</span>}
                      {lockedGroups.has(group.id) ? (
                        <span className="cfg-tag quiet">As quoted</span>
                      ) : (
                        isOpen(group, options) && <span className="cfg-tag alert">Choose one</span>
                      )}
                    </legend>
                    <div className="cfg-chips">
                      {options.map((o) => {
                        const on = chosen.has(o.id);
                        return (
                          <button
                            key={o.id}
                            type="button"
                            aria-pressed={on}
                            disabled={lockedGroups.has(group.id) && !on}
                            onClick={() => pick(group, o)}
                            className="cfg-chip"
                          >
                            {o.swatch && <span aria-hidden className="cfg-swatch" style={{ backgroundColor: o.swatch }} />}
                            {group.multi && on && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                            {o.name}
                            {prices?.pctOfBuild[o.id] ? (
                              <span className="cfg-chip-price">{prices.pctOfBuild[o.id]}%</span>
                            ) : prices?.gstFree[o.id] ? (
                              <span className="cfg-chip-price">{money(prices.gstFree[o.id])}</span>
                            ) : prices?.perMetre[o.id] ? (
                              <span className="cfg-chip-price">
                                {optionPrice(o) > 0 ? `+${money(withGst(optionPrice(o)).inc)}` : `${money(withGst(prices.options[o.id] ?? 0).inc)}/m`}
                              </span>
                            ) : (
                              optionPrice(o) > 0 && <span className="cfg-chip-price">+{money(withGst(optionPrice(o)).inc)}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {details.length > 0 && <p className="cfg-detail">{details.join(" · ")}</p>}
                    {options
                      .filter((o) => o.custom && chosen.has(o.id))
                      .map((o) => (
                        <label key={o.id} className="cfg-typed">
                          <span className="field-label">
                            {/length|height|width/i.test(group.name) ? `${group.name} in millimetres` : `${group.name}: your details`}
                          </span>
                          <input
                            value={typed[o.id] ?? ""}
                            onChange={(e) => setTyped((t) => ({ ...t, [o.id]: e.target.value }))}
                            placeholder={/length|height|width/i.test(group.name) ? "e.g. 5200" : "Tell us what you need"}
                            inputMode={/length|height|width/i.test(group.name) ? "numeric" : undefined}
                            autoComplete="off"
                            maxLength={120}
                            className="field"
                          />
                        </label>
                      ))}
                  </fieldset>
                );
              })}
              <button type="button" className="cfg-next" onClick={() => goTo(next)}>
                Next: {nextTitle} <span aria-hidden>→</span>
              </button>
            </Step>
          );
        })}

        <Step
          n={sectionSteps.length + 2}
          of={stepIds.length}
          title="Review your build"
          status={openCount ? `${openCount} to choose` : "Ready to send"}
          alert={openCount > 0}
          open={openStep === "review"}
          onToggle={() => toggle("review")}
        >
          <div className="cfg-sheet">
            <div className="cfg-sheet-head">
              <p className="mlabel">Build sheet</p>
              <b>{buildName}</b>
              <span>
                {[isArrowTrailer ? "Arrow" : truckName, `${work} work`, reference.trim()].filter(Boolean).join(" · ")}
              </span>
            </div>
            {sheet.map(({ section, rows }) => (
              <div key={section.id} className="cfg-sheet-sec">
                <button type="button" onClick={() => goTo(section.id)}>
                  {section.title}
                  <span>Change</span>
                </button>
                <dl>
                  {rows.map(({ group, values, standard }) => (
                    <div key={group.id}>
                      <dt>{group.name}</dt>
                      <dd>
                        {values.join(", ")}
                        {standard && <em>Standard</em>}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
            {pricing && (
              <div className="cfg-sheet-total">
                <span>{pricing.quoted ? (pricing.deltaInc ? "With your changes" : "As quoted") : "Price guide"}</span>
                <b>{money(pricing.inc)}</b>
                <small>inc GST · {money(pricing.ex)} ex GST</small>
              </div>
            )}
            {openCount > 0 && (
              <p className="cfg-sheet-note">
                {openCount === 1 ? "One specification is" : `${openCount} specifications are`} still to choose. You
                can send the build as it is and we&rsquo;ll confirm the rest with you.
              </p>
            )}
          </div>
          {quoteMode && sendState !== "sent" ? (
            <div className="cfg-quote-send">
              <label htmlFor="cfg-note" className="field-label">
                Anything else to tell us? <span className="text-mute">(optional)</span>
              </label>
              <textarea
                id="cfg-note"
                rows={3}
                maxLength={2000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="field"
              />
              {sendError && (
                <p className="cfg-error" role="alert">
                  {sendError}
                </p>
              )}
              <div className="cfg-actions">
                <button
                  type="button"
                  className="btn btn-red send-btn"
                  data-pending={sendState === "sending" || undefined}
                  aria-busy={sendState === "sending" || undefined}
                  disabled={!quoteChanges || sendState === "sending"}
                  onClick={sendChanges}
                >
                  {sendState === "sending"
                    ? "Sending…"
                    : quoteChanges
                      ? `Send ${quoteChanges === 1 ? "this change" : `these ${quoteChanges} changes`} to Arrow`
                      : "Change an option first"}
                </button>
                <a className="btn btn-line" href={backToQuote}>
                  Back to your quote
                </a>
              </div>
            </div>
          ) : (
            <>
              {!quoteMode && (
                <div className="cfg-quote-send">
                  <label htmlFor="cfg-unsure" className="field-label">
                    Not sure about a choice? <span className="field-optional">optional</span>
                  </label>
                  <p className="field-hint" id="cfg-unsure-hint">
                    Tell us what you&rsquo;re unsure of and we&rsquo;ll talk it through before we quote. Or call{" "}
                    <a className="cfg-call" href={site.phoneHref}>
                      {site.phone}
                    </a>
                    .
                  </p>
                  <textarea
                    id="cfg-unsure"
                    rows={3}
                    maxLength={1000}
                    value={unsure}
                    onChange={(e) => setUnsure(e.target.value)}
                    aria-describedby="cfg-unsure-hint"
                    className="field"
                  />
                </div>
              )}
              {actions}
            </>
          )}
          <p className="cfg-fine">
            {quoteMode
              ? "We check every change and send you a revised quote to accept. Your current quote stays open as it is until then."
              : "Sending opens the quote form with this build attached."}
          </p>
        </Step>
      </div>
    </div>
    </>
  );
}
