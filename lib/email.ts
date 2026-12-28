"use server";

import { sendMail, bufferAttachments, isMailerConfigured } from "@/lib/mailer";
import { saveLead } from "@/lib/leads";
import { getBuildConfig } from "@/lib/build-options";
import { FALLBACK_PRODUCTS, SERVICE_ENQUIRIES } from "@/data/enquiry-types";
import { uploadLeadAttachments } from "@/lib/lead-attachments";
import { getEmailSetting } from "@/lib/email-config";
import { isFormFiller } from "@/lib/form-filler";
import {
  isEmail,
  isPhone,
  dash,
  escapeHtml,
  createRateLimiter,
  readAttachments,
} from "@/lib/form-utils";

// Internal-only consts/types. A `"use server"` module is restricted to
// exporting async functions, so these stay private to this file.
const staticEnquiries: readonly string[] = [...FALLBACK_PRODUCTS, ...SERVICE_ENQUIRIES];

/**
 * Build products are named in the dashboard, so they're checked against it.
 * Anything that reads as a build is let through if the dashboard can't be
 * reached, because a real enquiry must never bounce over a lookup.
 */
async function isEnquiryType(value: string) {
  if (staticEnquiries.includes(value)) return true;
  if (!/^[\p{L}\p{N} &/.,()'-]{1,80}$/u.test(value)) return false;
  if (/tipper|trailer|truck body/i.test(value)) return true;
  const config = await getBuildConfig();
  return Boolean(config?.categories.some((c) => c.name === value));
}

type SubmitResult =
  | { ok: true }
  | { ok: false; error: string; field?: string };

const TO = process.env.QUOTE_EMAIL_TO ?? "sales@arrowindustries.com.au";

const GENERIC_ERROR =
  "Something went wrong. Please call us on 0499 717 171 or email sales@arrowindustries.com.au.";
const UPLOAD_ERROR =
  "File upload failed. Please try again or email your files to sales@arrowindustries.com.au.";

/* ---------- Attachment whitelist (images + PDF) ---------- */

const ALLOWED_MIME = /^(image\/|application\/pdf$)/i;
const ALLOWED_EXT = /\.(jpe?g|png|gif|webp|heic|heif|bmp|tiff?|pdf)$/i;

// 5 submissions per 10 minutes per IP, shared across instances via Vercel KV.
const checkRateLimit = createRateLimiter("quote");

/* ---------- Server action ---------- */

/** The configurator's selections, kept with the lead for the dashboard. */
function parseBuildConfiguration(value: FormDataEntryValue | null): unknown {
  if (typeof value !== "string" || !value || value.length > 12000) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export async function submitQuoteForm(
  _prevState: SubmitResult | null,
  formData: FormData,
): Promise<SubmitResult> {
  // Honeypot — silently accept (so bots think it worked) without sending.
  const honeypot = String(formData.get("website") ?? "").trim();
  if (honeypot) return { ok: true };

  const name = String(formData.get("fullName") ?? "").trim();
  const business = String(formData.get("companyName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const location = String(formData.get("location") ?? "").trim();
  const enquiryTypeRaw = String(formData.get("enquiryType") ?? "").trim();
  const vehicleMake = String(formData.get("vehicleMake") ?? "").trim();
  const vehicleModel = String(formData.get("vehicleModel") ?? "").trim();
  const vehicle = [vehicleMake, vehicleModel].filter(Boolean).join(" ");
  const vehicleYear = String(formData.get("vehicleYear") ?? "").trim();
  const vin = String(formData.get("vinNumber") ?? "").trim();
  const payload = String(formData.get("payloadDetails") ?? "").trim();
  const timeframe = String(formData.get("timeframe") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const customerReference = String(formData.get("customerReference") ?? "").trim().slice(0, 80);
  const buildType = String(formData.get("buildType") ?? "").trim().slice(0, 60);
  const message = [
    buildType && !description.includes(buildType) ? `Build type: ${buildType}` : "",
    customerReference && !description.includes(customerReference)
      ? `Customer reference: ${customerReference}`
      : "",
    description,
  ]
    .filter(Boolean)
    .join("\n\n");
  const buildConfiguration = parseBuildConfiguration(formData.get("buildConfiguration"));

  // A program filling in the form is accepted and dropped, like the honeypot.
  if (isFormFiller(name, [business, location, vehicleMake, vehicleModel, vin, payload, timeframe, description])) {
    console.warn("[quote] Dropped a submission that looks like a form filler.");
    return { ok: true };
  }

  // Validation
  if (!name) {
    return { ok: false, error: "Please provide your name.", field: "fullName" };
  }
  if (!email && !phone) {
    return {
      ok: false,
      error: "Please provide either an email address or a phone number.",
      field: "email",
    };
  }
  if (email && !isEmail(email)) {
    return {
      ok: false,
      error: "That email address doesn't look right. It needs an @ and a domain, like name@example.com.au.",
      field: "email",
    };
  }
  if (phone && !isPhone(phone)) {
    return {
      ok: false,
      error: "That phone number doesn't look right. Enter 7 to 15 digits, like 0412 345 678.",
      field: "phone",
    };
  }
  if (!(await isEnquiryType(enquiryTypeRaw))) {
    return {
      ok: false,
      error: "Please select an enquiry type.",
      field: "enquiryType",
    };
  }
  if (!message && !vehicle) {
    return {
      ok: false,
      error:
        "Please describe what you need or provide vehicle / chassis details.",
      field: "description",
    };
  }

  // Rate limit (after validation so attackers can't spam to identify limits)
  const rl = await checkRateLimit();
  if (!rl.ok) {
    return {
      ok: false,
      error:
        "You've sent a few enquiries already. Please try again in 10 minutes, or call us on 0499 717 171.",
    };
  }

  // Attachments — validate, read into Buffers, build Resend attachments array
  const att = await readAttachments(formData.getAll("attachments"), {
    allowedMime: ALLOWED_MIME,
    allowedExt: ALLOWED_EXT,
    typeError: (name) =>
      `${name} isn't a supported type. Images and PDFs only.`,
    tooLargeError:
      "Attachments are too large to email. Please email them directly to sales@arrowindustries.com.au.",
    uploadError: UPLOAD_ERROR,
    logTag: "quote",
  });
  if (!att.ok) return { ok: false, error: att.error };
  const attachments = att.attachments;

  // Build the email
  const enquiryType = enquiryTypeRaw;
  const subject = `New Arrow Quote Request — ${enquiryType}`;
  const attachmentNames = attachments.map((a) => a.filename);
  const fields: EmailFields = {
    name,
    business,
    email,
    phone,
    location,
    enquiryType,
    vehicleMake,
    vehicleModel,
    vehicleYear,
    vin,
    payload,
    timeframe,
    message,
    attachmentNames,
  };
  const text = renderText(fields);
  const html = renderHtml(fields);

  // Upload attachments to Storage so they're viewable in the dashboard
  // (best-effort; falls back to filenames if Storage isn't configured).
  const storedAttachments = await uploadLeadAttachments(attachments, "quote");

  // Persist to Supabase — the durable record and source of truth for the
  // dashboard. Whether THIS succeeds (not the email) decides the submission.
  const saved = await saveLead({
    source: "quote",
    name,
    businessName: business,
    email,
    phone,
    location,
    enquiryType,
    timeframe,
    message,
    attachments: storedAttachments.length ? storedAttachments : attachmentNames,
    details: {
      vehicleMake,
      vehicleModel,
      vehicleYear,
      vin,
      payload,
      ...(buildType ? { buildType } : {}),
      ...(customerReference ? { customerReference } : {}),
      ...(buildConfiguration ? { buildConfiguration } : {}),
    },
  });

  // Email is a best-effort alert. The lead is already recorded above (and its
  // attachments stored + dashboard notified), so a mail failure must NOT bounce
  // a captured enquiry.
  let emailed = false;
  if (isMailerConfigured()) {
    try {
      await sendMail({
        to: await getEmailSetting("quote_email_to", TO),
        replyTo: email || undefined,
        subject,
        html,
        attachments:
          attachments.length > 0 ? bufferAttachments(attachments) : undefined,
      });
      emailed = true;
    } catch (err) {
      console.error("[quote] sendMail error (non-fatal):", err);
    }
  } else {
    console.warn(
      "[quote] M365 mailer not configured — email not sent. Payload:\n",
      text,
    );
  }

  // Succeed as long as the enquiry was durably captured or at least emailed.
  if (!saved && !emailed) {
    return { ok: false, error: GENERIC_ERROR };
  }
  return { ok: true };
}

/* ---------- Renderers ---------- */

interface EmailFields {
  name: string;
  business: string;
  email: string;
  phone: string;
  location: string;
  enquiryType: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: string;
  vin: string;
  payload: string;
  timeframe: string;
  message: string;
  attachmentNames: string[];
}

function renderText(f: EmailFields) {
  return [
    "New Arrow Industries quote request",
    "",
    `Name: ${dash(f.name)}`,
    `Business: ${dash(f.business)}`,
    `Email: ${dash(f.email)}`,
    `Phone: ${dash(f.phone)}`,
    `Location: ${dash(f.location)}`,
    `Enquiry Type: ${f.enquiryType}`,
    `Vehicle (Make): ${dash(f.vehicleMake)}`,
    `Model: ${dash(f.vehicleModel)}`,
    `Vehicle Year: ${dash(f.vehicleYear)}`,
    `VIN Number: ${dash(f.vin)}`,
    `Payload / Application: ${dash(f.payload)}`,
    `Preferred Timeframe: ${dash(f.timeframe)}`,
    "",
    "Message:",
    dash(f.message),
    "",
    `Attachments: ${
      f.attachmentNames.length > 0
        ? f.attachmentNames.join(", ")
        : "—"
    }`,
    "",
    "—",
    "Submitted from: Arrow Industries website",
    `Submitted at: ${new Date().toISOString()}`,
  ].join("\n");
}

function renderHtml(f: EmailFields) {
  const row = (label: string, value: string, multiline = false) => {
    const v = escapeHtml(dash(value));
    return `<tr>
      <td style="padding:10px 16px 10px 0;color:#666;font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;width:170px;vertical-align:top;">${label}</td>
      <td style="padding:10px 0;color:#111;font-size:15px;line-height:1.55;${multiline ? "white-space:pre-wrap;" : ""}">${v}</td>
    </tr>`;
  };

  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background:#fff;border:1px solid #e5e5e5;">
        <tr><td style="padding:28px 32px;background:#0a0a0a;color:#fff;">
          <div style="font-size:13px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;color:#e10600;">Arrow Industries</div>
          <div style="margin-top:6px;font-size:20px;font-weight:700;">New quote request — ${escapeHtml(f.enquiryType)}</div>
        </td></tr>
        <tr><td style="padding:28px 32px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            ${row("Name", f.name)}
            ${row("Business", f.business)}
            ${row("Email", f.email)}
            ${row("Phone", f.phone)}
            ${row("Location", f.location)}
            ${row("Enquiry Type", f.enquiryType)}
            ${row("Vehicle (Make)", f.vehicleMake)}
            ${row("Model", f.vehicleModel)}
            ${row("Vehicle Year", f.vehicleYear)}
            ${row("VIN Number", f.vin)}
            ${row("Payload / Application", f.payload, true)}
            ${row("Preferred Timeframe", f.timeframe)}
          </table>
          <div style="margin-top:24px;padding-top:20px;border-top:1px solid #e5e5e5;">
            <div style="color:#666;font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:8px;">Message</div>
            <div style="color:#111;font-size:15px;line-height:1.6;white-space:pre-wrap;">${escapeHtml(dash(f.message))}</div>
          </div>
          <div style="margin-top:24px;padding-top:20px;border-top:1px solid #e5e5e5;">
            <div style="color:#666;font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:8px;">Attachments</div>
            <div style="color:#111;font-size:15px;line-height:1.6;">${
              f.attachmentNames.length > 0
                ? f.attachmentNames
                    .map((n) => `• ${escapeHtml(n)}`)
                    .join("<br/>")
                : "—"
            }</div>
          </div>
        </td></tr>
        <tr><td style="padding:18px 32px;background:#fafafa;border-top:1px solid #e5e5e5;color:#888;font-size:12px;">
          Submitted from the Arrow Industries website. Reply directly to respond to the customer.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}
