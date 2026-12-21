import { NextResponse } from "next/server";
import { getClientIp } from "@/lib/client-ip";
import { rateLimit } from "@/lib/rate-limit";
import { contentMatchesType } from "@/lib/file-sniff";
import { todayISO, type Lead } from "@/lib/leads";
import { matchLeadForWebsiteQuote } from "@/lib/quote-links";
import { leadQuoteRollup, type QuoteForRollup } from "@/lib/proposal";
import { randomUUID } from "crypto";
import { initializeAdminApp } from "@/services/firebase-admin";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import {
  sendQuoteNotificationEmail,
  sendQuoteSlack,
  sendQuoteSMS,
  sendNewLeadAlert,
} from "@/services/notifications";
import { townOf } from "@/lib/sales-alerts";
import { z } from "zod";
import { spamReason } from "@/lib/spam-check";
import { verifyTurnstile } from "@/lib/turnstile";
import { sourceFromAdClick, type AdClick } from "@/lib/ad-click";
import { SOURCE_LABELS } from "@/lib/leads";
import { ownerForNewLead } from "@/lib/ad-lead-intake";
import { loadAdLeadSettings } from "@/services/ad-lead-intake";

// Site plans / prints homeowners attach to a quote. Kept tight: common photo
// formats plus PDF, 10MB decoded.
const ALLOWED_ATTACHMENT_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "application/pdf": "pdf",
};
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

// Map annotation validation: permissive on shape (marker/path types are open
// strings so viewer versions can evolve), strict on bounds (finite coords,
// capped array lengths and string sizes) so an abuser can't stuff megabytes
// into Firestore. Unknown extra keys are stripped by z.object(). A malformed
// annotation falls back to null via .catch() instead of failing the whole
// quote — a lead with a broken map is still a lead.
const latLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const boundedString = (max: number) => z.string().trim().max(max);

const mapAnnotationSchema = z
  .object({
    center: latLngSchema,
    zoom: z.number().min(0).max(30),
    markers: z
      .array(
        z.object({
          type: boundedString(50),
          position: latLngSchema,
          label: boundedString(200).optional(),
        })
      )
      .max(50)
      .optional()
      .default([]),
    paths: z
      .array(
        z.object({
          type: boundedString(50),
          points: z.array(latLngSchema).max(200),
          color: boundedString(50).optional().default(""),
          service: boundedString(50).optional(),
        })
      )
      .max(20)
      .optional()
      .default([]),
    polygons: z
      .array(
        z.object({
          type: boundedString(50),
          points: z.array(latLngSchema).max(200),
        })
      )
      .max(20)
      .optional()
      .default([]),
    // v2 fields (Leaflet quote-map tool) — all optional so legacy annotations
    // keep validating.
    labels: z
      .array(
        z.object({
          position: latLngSchema,
          text: boundedString(200),
        })
      )
      .max(30)
      .optional(),
    terrain: z
      .object({
        dists: z.array(z.number().finite().min(0).max(1_000_000)).max(60),
        elevs: z.array(z.number().finite().min(-1500).max(21000)).max(60),
      })
      .optional()
      .nullable(),
    runFeet: z.number().min(0).max(1_000_000).optional(),
    segmentFeet: z.array(z.number().min(0).max(1_000_000)).max(200).optional(),
    service: boundedString(100).optional(),
    pipeSize: boundedString(50).optional(),
    address: boundedString(400).optional(),
    version: z.number().int().min(0).max(1000).optional(),
  })
  .optional()
  .nullable()
  .catch(null);

const quoteSchema = z.object({
  name: z.string().trim().min(1).max(200),
  phone: z.string().trim().min(7).max(40),
  email: z.string().trim().email().max(200),
  address: z.string().trim().min(1).max(400),
  serviceType: z.string().trim().max(100).optional().default(""),
  description: z.string().trim().max(5000).optional().default(""),
  urgency: z.string().trim().max(50).optional().default("flexible"),
  mapAnnotation: mapAnnotationSchema,
  howHeard: z.string().trim().max(200).optional().default(""),
  soilType: z.string().trim().max(50).optional().default(""),
  attachment: z
    .object({
      name: z.string().trim().min(1).max(200),
      type: z.string().trim().max(100),
      dataBase64: z.string().max(14_500_000), // ~10MB decoded
    })
    .optional()
    .nullable(),
  /** Hidden trap field (people never see it) and how long the form was open. */
  hp: z.string().max(500).optional(),
  elapsedMs: z.number().int().min(0).max(86_400_000).optional(),
  // Cloudflare Turnstile token (src/lib/turnstile.ts); required once the keys are set.
  turnstileToken: z.string().max(4000).optional(),
  // Ad click IDs the browser kept from the landing URL (src/lib/ad-click.ts).
  // A malformed one is dropped rather than failing the lead.
  adClick: z
    .object({
      gclid: z.string().trim().max(300).optional(),
      gbraid: z.string().trim().max(300).optional(),
      wbraid: z.string().trim().max(300).optional(),
      fbclid: z.string().trim().max(300).optional(),
      ttclid: z.string().trim().max(300).optional(),
      utmSource: z.string().trim().max(300).optional(),
      utmMedium: z.string().trim().max(300).optional(),
      utmCampaign: z.string().trim().max(300).optional(),
      at: z.string().trim().max(40).optional(),
    })
    .optional()
    .catch(undefined),
});

// Flood protection for a public endpoint: 10 submits per IP per 10 minutes,
// shared across instances (Firestore counter).
async function rateLimited(ip: string): Promise<boolean> {
  const r = await rateLimit({ bucket: "quote-submit", key: ip, limit: 10, windowMs: 10 * 60_000 });
  return r.limited;
}

async function uploadAttachment(attachment: {
  name: string;
  type: string;
  dataBase64: string;
}): Promise<string> {
  const ext = ALLOWED_ATTACHMENT_TYPES[attachment.type];
  if (!ext) throw new Error("unsupported_type");

  const buffer = Buffer.from(attachment.dataBase64, "base64");
  if (buffer.length === 0 || buffer.length > MAX_ATTACHMENT_BYTES) {
    throw new Error("bad_size");
  }
  // The declared type comes from the browser; the bytes must agree with it.
  // This refuses SVG/HTML (or anything else) dressed up as a photo or PDF.
  if (!contentMatchesType(buffer, attachment.type)) {
    throw new Error("content_mismatch");
  }

  const app = initializeAdminApp();
  const bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  const bucket = bucketName ? getStorage(app).bucket(bucketName) : getStorage(app).bucket();

  // A Firebase download token makes the file linkable from the notification
  // email/Slack without public bucket rules or IAM signing permissions.
  const token = randomUUID();
  const path = `quoteUploads/${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
  await bucket.file(path).save(buffer, {
    contentType: attachment.type,
    metadata: { metadata: { firebaseStorageDownloadTokens: token } },
    resumable: false,
  });
  return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    if (await rateLimited(ip)) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    const raw = await request.json();
    const hasAttachment =
      raw && typeof raw === "object" && (raw as Record<string, unknown>).attachment;
    if (JSON.stringify(raw).length > (hasAttachment ? 15_000_000 : 100_000)) {
      return NextResponse.json({ error: "Request too large" }, { status: 413 });
    }
    const parsed = quoteSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "Missing or invalid fields" }, { status: 400 });
    }
    // "Are you human" check. 403 tells the form to show the check message.
    const human = await verifyTurnstile(parsed.data.turnstileToken, ip);
    if (!human.ok) {
      return NextResponse.json({ error: "human_check", reason: human.reason }, { status: 403 });
    }
    const {
      name,
      phone,
      email,
      address,
      serviceType,
      description,
      urgency,
      mapAnnotation,
      howHeard,
      soilType,
      attachment,
    } = parsed.data;
    // Which ad (if any) brought this person in. Undefined keys are dropped
    // so Firestore never sees an undefined value.
    const adClick: AdClick | undefined = parsed.data.adClick
      ? (Object.fromEntries(
          Object.entries(parsed.data.adClick).filter(([, v]) => typeof v === "string" && v !== "")
        ) as AdClick)
      : undefined;
    const adSource = sourceFromAdClick(adClick);
    const adFields = adClick && Object.keys(adClick).length > 0 ? { adClick } : {};

    // Bots: answer like it worked (so they don't adjust), but save nothing
    // and send no alerts. Kept in spamBlocked for a look if needed.
    const spam = spamReason({
      name,
      address,
      email,
      description,
      hp: parsed.data.hp,
      elapsedMs: parsed.data.elapsedMs,
    });
    if (spam) {
      try {
        await getFirestore(initializeAdminApp())
          .collection("spamBlocked")
          .add({ at: new Date().toISOString(), reason: spam, name: name.slice(0, 100), email: email.slice(0, 200), phone: phone.slice(0, 40), form: serviceType || "" });
      } catch {
        // logging is best effort
      }
      return NextResponse.json({ success: true });
    }

    let attachmentUrl = "";
    if (attachment) {
      try {
        attachmentUrl = await uploadAttachment(attachment);
      } catch {
        return NextResponse.json(
          { error: "Attachment must be a JPG, PNG, WEBP, HEIC, or PDF under 10MB" },
          { status: 400 }
        );
      }
    }

    const adminApp = initializeAdminApp();
    const db = getFirestore(adminApp);

    const createdAt = new Date().toISOString();
    // Someone already in the pipeline (a Meta ads lead, a past customer) with
    // the same phone or email: the request goes on their lead instead of
    // making a second one. Only a single clear match; a contractor account
    // or several matches make a new lead (the Leads page offers a merge).
    // Either way the quote is written with its leadId, so it is never loose.
    const existing = await (async () => {
      try {
        const snap = await db.collection("leads").select("phone", "email", "isAccount", "parentLeadId", "stage", "name", "private").get();
        const leads = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Partial<Lead>) }));
        const m = matchLeadForWebsiteQuote(leads, { phone, email });
        if (!m) return null;
        const isPrivate = leads.find((l) => l.id === m.id)?.private === true;
        return { ref: db.collection("leads").doc(m.id), stage: m.stage, by: m.by, isPrivate };
      } catch {
        return null;
      }
    })();
    // The quote and its lead are written together in one batch, so a quote
    // never points at a lead that was never saved. Awaited: on serverless
    // hosting anything still running after the response can be dropped.
    const leadRef = existing ? existing.ref : db.collection("leads").doc();
    // Who a brand-new lead goes to (Settings -> Ad lead forms; blank = Maddy).
    const owner = existing ? "" : ownerForNewLead((await loadAdLeadSettings(db).catch(() => null))?.defaultOwner);
    const quoteRef = db.collection("quoteRequests").doc();
    const batch = db.batch();
    batch.set(quoteRef, {
      leadId: leadRef.id,
      // A "Just mine" lead's quotes are hidden from non-owners too.
      ...(existing?.isPrivate ? { leadPrivate: true } : {}),
      origin: "website",
      estimateStatus: "draft",
      version: 0,
      name,
      phone,
      email,
      address,
      serviceType: serviceType || "",
      description: description || "",
      urgency: urgency || "flexible",
      mapAnnotation: mapAnnotation || null,
      mapImageUrl: "",
      propertyPhotos: attachmentUrl ? [attachmentUrl] : [],
      howHeard: howHeard || "",
      soilType: soilType || "",
      status: "new",
      notes: "",
      ...adFields,
      createdAt,
    });
    // "Website" or "Website (Google ads)" for the activity line and alerts.
    const fromLabel = adSource ? `Website (${SOURCE_LABELS[adSource]})` : "Website";
    if (existing) {
      const prior = await db.collection("quoteRequests").where("leadId", "==", leadRef.id).get();
      const quotes: QuoteForRollup[] = [
        ...prior.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as QuoteForRollup),
        { id: quoteRef.id, estimateStatus: "draft", version: 0, createdAt } as QuoteForRollup,
      ];
      const roll = leadQuoteRollup(quotes, todayISO(new Date(createdAt)));
      const closed = existing.stage === "lost" || existing.stage === "not_a_lead";
      batch.update(leadRef, {
        ...(closed ? { stage: "new", disqualifyReason: "", disqualifiedAt: "" } : {}),
        nextAction: "Call back (new website quote)",
        nextActionAt: todayISO(new Date(createdAt)),
        nextActionAuto: false,
        quoteCount: roll.quoteCount,
        ...(roll.quote ? { quoteId: roll.quoteId, quote: roll.quote } : {}),
        externalIds: FieldValue.arrayUnion(`quote:${quoteRef.id}`),
        activity: FieldValue.arrayUnion(
          {
            ts: createdAt,
            type: "system",
            text: `Quote request from the website${adSource ? ` via ${SOURCE_LABELS[adSource]}` : ""} (same ${existing.by} as this lead)${description ? `: ${description.slice(0, 300)}` : ""}`,
          },
          ...(closed ? [{ ts: createdAt, type: "system", text: "Reopened by a new website quote request" }] : [])
        ),
        updatedAt: createdAt,
      });
    } else
    // Every quote is also a lead in the pipeline so follow-up has one home.
    // The quote keeps the map and workbench; the lead tracks the person.
    batch.set(leadRef, {
      name,
      phone,
      email,
      address,
      serviceType: serviceType || "",
      // A lead from an ad click is filed under that ad (Google ads / Meta
      // ads) so the Leads page and cost per lead show where it came from.
      source: adSource ?? "website",
      ...adFields,
      ...(owner ? { owner } : {}),
      externalId: `quote:${quoteRef.id}`,
      quoteId: quoteRef.id,
      sourceNotes: description || "",
      leadAt: createdAt,
      stage: "new",
      nextAction: "Call back",
      nextActionAt: todayISO(new Date(createdAt)),
      notes: "",
      activity: [
        {
          ts: createdAt,
          type: "system",
          text: `Quote request from the website${adSource ? ` via ${SOURCE_LABELS[adSource]}` : ""}`,
        },
      ],
      touched: false,
      createdAt,
      updatedAt: createdAt,
    });
    await batch.commit();

    // Notifications: all awaited together. One failing doesn't stop the
    // others or fail the customer's request.
    const notices = await Promise.allSettled([
      sendQuoteNotificationEmail({
        name,
        phone,
        email,
        address,
        serviceType,
        description,
        attachmentUrl,
        mapAnnotation,
        soilType,
      }),
      sendQuoteSlack({
        name,
        phone,
        email,
        address,
        serviceType,
        description,
        urgency,
        attachmentUrl,
        soilType,
        mapAnnotation,
      }),
      sendQuoteSMS({ name, phone, serviceType }),
      // Each rep: email, and a text when Twilio is set up ("call within the
      // hour"). The office number already got the text above.
      sendNewLeadAlert(
        {
          id: leadRef.id,
          name,
          phone,
          wants: serviceType,
          town: townOf(address),
          source: existing ? `${fromLabel}, existing lead` : fromLabel,
          notes: description,
        },
        { privateLead: existing?.isPrivate === true, officeTexted: true }
      ),
    ]);
    notices.forEach((n, i) => {
      if (n.status === "rejected") console.error(`Quote notice ${["email", "slack", "sms", "alert"][i]} failed:`, n.reason);
    });

    // lead: true tells the form a real lead was saved, so it counts the
    // Google Ads / TikTok / Meta conversion. Blocked spam above gets success only.
    return NextResponse.json({ success: true, lead: true });
  } catch (error) {
    console.error("Quote submission error:", error);
    return NextResponse.json({ error: "Failed to submit quote" }, { status: 500 });
  }
}
