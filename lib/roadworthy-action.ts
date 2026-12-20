"use server";

/**
 * Roadworthy booking request — the website half of the dashboard's booking
 * system. Saves the request as a `pending` rwc_booking (staff approve or
 * reject it from the dashboard's Roadworthy tab), push-notifies staff, and
 * emails both the workshop and the customer. Emails are best-effort: the
 * Supabase record is the source of truth.
 *
 * Captures the full customer + vehicle details needed for the certificate
 * and invoicing (name split, ABN, licence, make/model/year, VIN) plus
 * optional photos, which are stored for the dashboard and attached to the
 * staff alert.
 */

import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { sendMail, bufferAttachments, isMailerConfigured } from "@/lib/mailer";
import { getEmailSetting } from "@/lib/email-config";
import { isEmail, isPhone, toAuPhone, escapeHtml, dash, createRateLimiter, readAttachments } from "@/lib/form-utils";
import { uploadLeadAttachments } from "@/lib/lead-attachments";
import { notifyDashboardNewRwcBooking } from "@/lib/notify-dashboard";
import { getRwcBookingOptions } from "@/lib/roadworthy";
import { getRwcSlots } from "@/lib/roadworthy-slots";
import {
  isoWeekday, rwcCleanTime, rwcClock, rwcClosuresOn, rwcDateProblem, rwcKindMins, rwcKindOf, rwcToMin, rwcTooLong, rwcWindowHit, shopToday,
} from "@/lib/roadworthy-rules";
import { site } from "@/data/site";

type SubmitResult =
  | { ok: true }
  | { ok: false; error: string; field?: string };

const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const LOGO_URL = "https://arrowindustries.com.au/images/logo-black.png";

const rateLimit = createRateLimiter("roadworthy");

/** ABN checksum (ATO modulus-89 weighting) on the 11 digits. */
function isValidAbn(raw: string): boolean {
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 11) return false;
  const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  const sum = weights.reduce((acc, w, i) => acc + w * (Number(digits[i]) - (i === 0 ? 1 : 0)), 0);
  return sum % 89 === 0;
}

const fullAddress = `${site.address.line1}, ${site.address.suburb} ${site.address.state} ${site.address.postcode}`;

/** Branded wrapper matching the dashboard's purchase-order emails. */
function shell(title: string, inner: string): string {
  return `
  <div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:640px">
    <img src="${LOGO_URL}" alt="${escapeHtml(site.name)}" style="height:44px;margin-bottom:10px">
    <h2 style="margin:0 0 2px">${escapeHtml(site.name)} — ${escapeHtml(title)}</h2>
    <div style="color:#666;font-size:13px;margin-bottom:16px;line-height:1.5">${escapeHtml(site.legalName)} t/a ${escapeHtml(site.name)} · ABN ${escapeHtml(site.abn)}<br>${escapeHtml(fullAddress)}</div>
    <div style="font-size:14px;line-height:1.6">${inner}</div>
    <p style="color:#888;font-size:12px;margin-top:20px;border-top:1px solid #eee;padding-top:12px">
      Questions? Reply to this email or call us on <a href="${site.phoneHref}" style="color:#888">${site.phone}</a>.<br>
      ${escapeHtml(site.name)} · ${escapeHtml(fullAddress)}
    </p>
  </div>`;
}

/** Dollars to the cent with the thousands marked: $1,200.00, never $1200.00. */
const aud = (n: number) =>
  `$${n.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * The day a customer picked, written the way a person reads it: "Friday 18
 * December 2026", not the form's 2026-12-18. The date is a calendar day with no
 * clock, so it is pinned to UTC both ways and can't slip to the day before.
 */
const longDate = (ymd: string) => {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return ymd;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString("en-AU", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
};

const detailRow = (label: string, value: string) =>
  `<tr><td style="padding:6px 16px 6px 0;color:#666;vertical-align:top;white-space:nowrap">${label}</td><td style="padding:6px 0">${value}</td></tr>`;

export async function submitRoadworthyBooking(
  _prevState: SubmitResult | null,
  formData: FormData,
): Promise<SubmitResult> {
  // Honeypot — silently accept so bots think it worked.
  if (String(formData.get("website") ?? "").trim()) return { ok: true };

  const service = String(formData.get("service") ?? "") === "defect" ? "defect" : "rwc";
  const firstName = String(formData.get("firstName") ?? "").trim();
  const lastName = String(formData.get("lastName") ?? "").trim();
  const company = String(formData.get("companyName") ?? "").trim();
  const abn = String(formData.get("abn") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const licence = String(formData.get("licenceNumber") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const make = String(formData.get("vehicleMake") ?? "").trim();
  const model = String(formData.get("vehicleModel") ?? "").trim();
  const yearRaw = String(formData.get("vehicleYear") ?? "").trim();
  const vin = String(formData.get("vin") ?? "").trim().toUpperCase();
  const rego = String(formData.get("rego") ?? "").trim();
  const vehicleTypeRaw = String(formData.get("vehicleType") ?? "").trim();
  const vehicleTypeOther = String(formData.get("vehicleTypeOther") ?? "").trim();
  // "Other…" options carry a __other_* value; the real type is typed in.
  const vehicleType = vehicleTypeRaw.startsWith("__other") ? vehicleTypeOther : vehicleTypeRaw;
  const axlesRaw = String(formData.get("axles") ?? "").trim();
  // 1st inspection or a re-inspection after a fail (staff confirm free at
  // approval). Only a roadworthy can be a 2nd inspection here: the form keeps
  // the answer when the customer switches to a defect clearance, and it must
  // not come along.
  const kind = rwcKindOf(service, String(formData.get("inspectionRound") ?? ""));
  const inspectionRound = kind === "second" ? "second" : "first";
  const preferredDate = String(formData.get("preferredDate") ?? "").trim();
  const preferredTimeRaw = String(formData.get("preferredTime") ?? "").trim();
  const message = String(formData.get("message") ?? "").trim();

  // Nothing typed is saved longer than its field allows. Checked before
  // anything else so the answer names the field instead of failing on a rule
  // further down that the extra text happened to trip.
  const tooLong = rwcTooLong({
    firstName, lastName, companyName: company, abn, email, phone, licenceNumber: licence, address,
    vehicleType: vehicleTypeRaw, vehicleTypeOther, vehicleMake: make, vehicleModel: model, vin, rego, message,
  });
  if (tooLong) return { ok: false, error: tooLong.error, field: tooLong.field };

  if (!firstName) return { ok: false, error: "Please provide your first name.", field: "firstName" };
  if (!lastName) return { ok: false, error: "Please provide your last name.", field: "lastName" };
  if (company && !abn)
    return { ok: false, error: "Please provide the company's ABN.", field: "abn" };
  if (abn && !isValidAbn(abn))
    return { ok: false, error: "That ABN doesn't look right — it should be 11 digits.", field: "abn" };
  if (!phone) return { ok: false, error: "Please provide a phone number.", field: "phone" };
  if (!isPhone(phone))
    return { ok: false, error: "That phone number doesn't look right. Enter 7 to 15 digits, like 412 345 678.", field: "phone" };
  if (!email) return { ok: false, error: "Please provide an email address.", field: "email" };
  if (!isEmail(email))
    return { ok: false, error: "That email address doesn't look right. It needs an @ and a domain, like name@example.com.au.", field: "email" };
  if (!licence)
    return { ok: false, error: "Please provide your driver licence number.", field: "licenceNumber" };
  if (address.length < 8)
    return { ok: false, error: "Please provide your residential address as shown on your licence.", field: "address" };
  if (!vehicleTypeRaw)
    return { ok: false, error: "Please select the vehicle type.", field: "vehicleType" };
  if (!vehicleType)
    return { ok: false, error: "Please type the vehicle type.", field: "vehicleTypeOther" };
  const axles = Number(axlesRaw);
  if (!axlesRaw || !Number.isInteger(axles) || axles < 2 || axles > 6)
    return { ok: false, error: "Please select the number of axles (2–6).", field: "axles" };
  if (!make) return { ok: false, error: "Please provide the vehicle make.", field: "vehicleMake" };
  if (!model) return { ok: false, error: "Please provide the vehicle model.", field: "vehicleModel" };
  const year = Number(yearRaw);
  const maxYear = new Date().getFullYear() + 1;
  if (!/^\d{4}$/.test(yearRaw) || year < 1950 || year > maxYear)
    return { ok: false, error: `Please provide the build year (1950–${maxYear}).`, field: "vehicleYear" };
  if (vin.replace(/\s/g, "").length < 5)
    return { ok: false, error: "Please provide the VIN (it's on the compliance plate).", field: "vin" };

  const options = await getRwcBookingOptions();
  const { leadDays, days, closures, axlePrices, defectPrice, showPrices } = options;
  // A 2nd inspection and a defect clearance are short jobs. The request is
  // saved, and its time checked, at the length of what is being asked for.
  const visitMins = rwcKindMins(options, kind);

  if (!preferredDate || !/^\d{4}-\d{2}-\d{2}$/.test(preferredDate))
    return { ok: false, error: "Please pick a preferred date.", field: "preferredDate" };
  // Counted from today at the workshop. The server's own day is UTC, which is
  // still yesterday here until about 11 am, and let a same-day date through a
  // one-day notice period. The far end is the last day the calendar offers.
  const dateProblem = rwcDateProblem(preferredDate, shopToday(), leadDays);
  if (dateProblem === "invalid")
    return { ok: false, error: "Please pick a date from the calendar.", field: "preferredDate" };
  if (dateProblem === "too-soon")
    return {
      ok: false,
      error: leadDays > 0 ? `Bookings need at least ${leadDays} day${leadDays === 1 ? "" : "s"} notice — please pick a later date.` : "Please pick a date from today onwards.",
      field: "preferredDate",
    };
  if (dateProblem === "too-far")
    return { ok: false, error: "That date is further ahead than we are booking yet. Please pick an earlier date, or call us.", field: "preferredDate" };
  const isoDay = isoWeekday(preferredDate);
  if (!days.includes(isoDay)) {
    const open = days.map((d) => DAY_NAMES[d]).filter(Boolean).join(", ");
    return { ok: false, error: `Inspections run ${open} — please pick one of those days.`, field: "preferredDate" };
  }
  // A closure with no times shuts the day. One with times only takes that
  // window out: the calendar offers the rest of the day, so the day itself is
  // not refused here.
  const shut = rwcClosuresOn(closures, preferredDate);
  if (shut.wholeDay)
    return {
      ok: false,
      error: `We're closed that day${shut.wholeDay.reason ? ` (${shut.wholeDay.reason})` : ""} — please pick another date.`,
      field: "preferredDate",
    };

  // "any", or a time from the picker. Anything else was not typed by our form
  // and used to be saved as it came.
  const preferredTime = rwcCleanTime(preferredTimeRaw);
  if (preferredTime === null)
    return { ok: false, error: "Please pick a time from the list, or choose Any time.", field: "preferredTime" };
  if (preferredTime !== "any") {
    const hit = rwcWindowHit(shut.windows, rwcToMin(preferredTime), visitMins);
    if (hit)
      return {
        ok: false,
        error: `We're closed from ${rwcClock(hit.start)} to ${rwcClock(hit.end)} that day${hit.reason ? ` (${hit.reason})` : ""}. Please pick another time.`,
        field: "preferredTime",
      };
  }

  // Optional photos and paperwork (a defect notice, an earlier report, rego
  // papers): images, PDFs and Word documents. Sizes are enforced by
  // lib/upload-limits.ts (Vercel rejects request bodies past 4.5MB), and the
  // browser shrinks photos before they get here.
  const photoResult = await readAttachments(formData.getAll("photos"), {
    allowedMime: /^(image\/|application\/pdf$|application\/msword$|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document$)/i,
    allowedExt: /\.(jpe?g|png|gif|webp|heic|heif|bmp|tiff?|pdf|docx?)$/i,
    typeError: (name) => `${name} can't be attached — please add photos, PDFs or Word documents.`,
    tooLargeError: "Those files are too large combined — please add fewer or smaller files.",
    uploadError: "We couldn't read one of your files — please try again.",
    logTag: "roadworthy",
  });
  if (!photoResult.ok) return { ok: false, error: photoResult.error, field: "photos" };
  const photos = photoResult.attachments;
  // Vercel rejects bodies over ~4.5MB before we ever run; anything that got
  // this far but is still suspiciously large gets a friendly error instead.
  if (photos.reduce((n, p) => n + p.content.length, 0) > 4_000_000)
    return { ok: false, error: "Those files are too large combined — please try fewer or smaller files.", field: "photos" };

  // Same-day requests can't ask for a time already passed (Melbourne time).
  if (/^\d{2}:\d{2}$/.test(preferredTime)) {
    const nowMel = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Melbourne", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    if (nowMel === preferredDate) {
      const nowTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Australia/Melbourne", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
      if (preferredTime <= nowTime)
        return { ok: false, error: "That time has already passed today — pick a later slot or another day.", field: "preferredTime" };
    }
  }

  // The picker only offers free slots, but re-check at submit time — someone
  // else may have been confirmed into the slot since the page loaded.
  if (/^\d{2}:\d{2}$/.test(preferredTime)) {
    try {
      const live = await getRwcSlots(preferredDate, kind);
      if (!live.closed && live.slots.length && !live.slots.some((s) => s.value === preferredTime))
        return {
          ok: false,
          error: "That time was just taken — please pick another slot.",
          field: "preferredTime",
        };
    } catch {
      /* best-effort — staff resolve clashes at approval */
    }
  }

  const limited = await rateLimit();
  if (!limited.ok)
    return { ok: false, error: "You've sent a few requests already. Please try again in 10 minutes, or call us on 0499 717 171." };

  const serviceLabel = kind === "defect" ? "defect clearance certificate" : kind === "second" ? "2nd inspection" : "roadworthy inspection";
  const name = `${firstName} ${lastName}`;
  const vehicleText = [year, make, model].filter(Boolean).join(" ");
  // "any" or an "HH:MM" slot from the live schedule picker.
  const timeStored = preferredTime === "any" ? "Any time" : preferredTime;
  const timeLabel = /^\d{2}:\d{2}$/.test(timeStored)
    ? (() => {
        const [h, m] = timeStored.split(":").map(Number);
        return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
      })()
    : timeStored;

  // Store photos so the dashboard can show them (best-effort).
  const storedPaths = await uploadLeadAttachments(photos, "roadworthy");

  // 1) Durable record → dashboard approval queue. Newer columns degrade
  //    gracefully: attachments (036) and detail fields (035) are dropped in
  //    turn if those migrations haven't been run yet.
  let saved = false;
  const sb = getSupabaseAdmin();
  if (sb) {
    const baseRow = {
      status: "pending",
      source: "website",
      name,
      business_name: company || null,
      email,
      phone: toAuPhone(phone),
      rego: rego || null,
      vehicle: vehicleText,
      vehicle_type: vehicleType,
      // A 2nd inspection is free inside 14 days of the first and a full
      // inspection after it, and only the workshop can tell which. No price is
      // saved for one: the dashboard reads "none" as "set at approval", where
      // a 0 would say it had already been decided free.
      price: kind === "second" ? null : kind === "defect" ? defectPrice : axlePrices[String(axles)] ?? null,
      duration_mins: visitMins,
      preferred_date: preferredDate,
      preferred_time: timeStored,
      notes: message || null,
    };
    const detailRowDb = {
      first_name: firstName,
      last_name: lastName,
      abn: abn || null,
      licence_number: licence,
      vehicle_make: make,
      vehicle_model: model,
      vehicle_year: year,
      vin,
    };
    const withPhotos = storedPaths.length ? { attachments: storedPaths } : {};
    const roundDb = inspectionRound === "second" ? { inspection_round: "second" } : {};
    const attempts: Record<string, unknown>[] = [
      { ...baseRow, ...detailRowDb, axles, address, ...withPhotos, ...roundDb, ...(service === "defect" ? { service } : {}) },
      { ...baseRow, ...detailRowDb, axles, address, ...withPhotos, ...(service === "defect" ? { service } : {}) },
      { ...baseRow, ...detailRowDb, axles, address, ...withPhotos },
      { ...baseRow, ...detailRowDb, axles, ...withPhotos },
      ...(storedPaths.length ? [{ ...baseRow, ...detailRowDb, ...withPhotos }] : []),
      { ...baseRow, ...detailRowDb },
      baseRow,
    ];
    for (const row of attempts) {
      const { error } = await sb.from("rwc_bookings").insert(row);
      if (!error) {
        saved = true;
        break;
      }
      if (!/column|schema cache/i.test(error.message)) {
        console.error("[roadworthy] Insert error:", error.message);
        break;
      }
    }
    if (saved) await notifyDashboardNewRwcBooking({ name, inspection: vehicleType, preferredDate });
  }

  // 2) Staff alert email (photos attached).
  let emailed = false;
  if (isMailerConfigured()) {
    const to = await getEmailSetting("roadworthy_email_to", "LVT@arrowindustries.com.au");
    const fromMailbox = await getEmailSetting("roadworthy_email_from", "LVT@arrowindustries.com.au");
    // Send as the roadworthy mailbox; retry as the default if it can't send.
    const sendAs = async (opts: Parameters<typeof sendMail>[0]) => {
      try {
        await sendMail({ ...opts, from: fromMailbox });
      } catch (err) {
        console.error(`[roadworthy] send as ${fromMailbox} failed — retrying as default:`, err);
        await sendMail(opts);
      }
    };
    const rows = [
      ["Service", kind === "defect" ? "Defect clearance certificate" : kind === "second" ? "Roadworthy 2nd inspection (re-inspection)" : "Roadworthy inspection (RWC)"],
      ["Name", name],
      ["Company", dash(company)],
      ["ABN", dash(abn)],
      ["Email", email],
      ["Phone", phone],
      ["Licence no.", licence],
      ["Address", address],
      ["Vehicle type", vehicleType],
      ["Axles", String(axles)],
      ["Vehicle", vehicleText],
      ["VIN", vin],
      ["Rego", dash(rego.toUpperCase())],
      ["Preferred date", longDate(preferredDate)],
      ["Preferred time", timeLabel],
      ["Photos & documents", photos.length ? `${photos.length} attached` : "—"],
      ["Notes", dash(message)],
    ]
      .map(([k, v]) => detailRow(k, escapeHtml(v)))
      .join("");
    try {
      await sendAs({
        to,
        subject: `${service === "defect" ? "Defect clearance" : "Roadworthy"} booking request — ${name}${rego ? ` (${rego.toUpperCase()})` : ""}`,
        html: shell(`${service === "defect" ? "Defect clearance" : "Roadworthy"} booking request`, `
          <p><strong>New ${serviceLabel} request</strong> from the website — approve or reject it in the dashboard's Roadworthy tab.</p>
          <table style="border-collapse:collapse;font-size:14px;border-top:2px solid #ddd;border-bottom:2px solid #ddd">${rows}</table>
        `),
        replyTo: email || undefined,
        attachments: bufferAttachments(photos),
      });
      emailed = true;
    } catch (err) {
      console.error("[roadworthy] staff email error (non-fatal):", err);
    }

    // 3) Customer acknowledgement. Only once the request has landed
    //    somewhere: saved, or in front of staff. Sent regardless, a customer
    //    could read the error on the page and then "we've received your
    //    request" in their inbox, for a request nobody has.
    if (email && (saved || emailed)) {
      // A 2nd inspection is never quoted the full price, here or on the form.
      const listPrice = kind === "second" ? null : kind === "defect" ? defectPrice : axlePrices[String(axles)];
      const pricedRow = showPrices && listPrice != null;
      try {
        await sendAs({
          to: email,
          subject: `${service === "defect" ? "Defect clearance" : "Roadworthy"} booking request received — Arrow Industries`,
          html: shell("Booking request received", `
            <p>Hi ${escapeHtml(firstName)},</p>
            <p>Thanks — we've received your ${serviceLabel} request:</p>
            <table style="border-collapse:collapse;font-size:14px;border-top:2px solid #ddd;border-bottom:2px solid #ddd;margin:8px 0">
              ${detailRow("Vehicle", `<strong>${escapeHtml(vehicleText)}</strong>${rego ? ` (${escapeHtml(rego.toUpperCase())})` : ""}`)}
              ${service === "defect" ? detailRow("Service", "<strong>Heavy Vehicle Defect Clearance Certificate</strong>") : ""}
              ${detailRow("Vehicle type", `${escapeHtml(vehicleType)} · ${axles} axle${axles === 1 ? "" : "s"}`)}
              ${detailRow("Requested", `<strong>${escapeHtml(longDate(preferredDate))}</strong> · ${escapeHtml(timeLabel)}`)}
              ${pricedRow ? detailRow("Indicative price", `<strong>${aud(listPrice)} + GST</strong>`) : ""}
              ${showPrices && kind === "second" ? detailRow("Price", "Free if it is within 14 days of your first inspection; we confirm when we approve it.") : ""}
            </table>
            ${pricedRow ? `<p style="color:#666;font-size:13px;margin-top:2px">The indicative price is based on the vehicle details provided — the final price may change once your booking and vehicle details are confirmed.</p>` : ""}
            <p>This isn't confirmed yet: our team will check the schedule and email you a confirmed time, usually within the same business day. </p>
            <p>Once confirmed, please <strong>bring the vehicle to the workshop 15 minutes before your inspection time</strong>. Vehicles that arrive late may have their booking cancelled. Please arrive close to that time rather than well ahead, so vehicles aren't left waiting outside the workshop.</p>
            <p>Need it urgently? Call us on <a href="${site.phoneHref}">${site.phone}</a>.</p>
          `),
        });
      } catch (err) {
        console.error("[roadworthy] customer ack error (non-fatal):", err);
      }
    }
  }

  if (!saved && !emailed) {
    return { ok: false, error: "Something went wrong sending your request. Please call us on 0499 717 171 and we'll book you in." };
  }
  return { ok: true };
}
