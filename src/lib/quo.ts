// Quo (formerly OpenPhone): FiberNorth's sales line for calling and texting
// leads, so customers see the FiberNorth number instead of a personal cell.
// Pure helpers only (no Firebase, no crypto), safe in the browser.
//
// - The lead card's existing Call and Text buttons open the Quo app on a
//   phone, from the sales line, when QUO_LINE is set (Quo's deep links work
//   in its mobile apps only). On a computer, and while QUO_LINE is empty,
//   they keep using tel: and sms: as before.
// - Quo tells us about a lead texting or calling the sales line through a
//   webhook (/api/quo/webhook); quoEventEntry() turns that into the lead's
//   history line. Our own outgoing calls and texts are still logged from the
//   Call and Text windows, as today.

import { DUE_STAGES, phoneKey, type LeadActivity, type Lead, type LeadStage } from "@/lib/leads";

/**
 * The Quo sales line in E.164 (+12315551234). Empty until FiberNorth's Quo
 * number is picked; set it here once it is.
 */
export const QUO_LINE = "";

/** "+1" and the last 10 digits, or "" when the number is too short. */
export function e164(phone: string | null | undefined): string {
  const k = phoneKey(String(phone || ""));
  return k.length === 10 ? `+1${k}` : "";
}

/** Opens a call to `to` in the Quo phone app, from `from` (the sales line). */
export function quoDialUrl(to: string, from: string = QUO_LINE): string {
  const parts = [`number=${encodeURIComponent(e164(to) || to)}`];
  if (e164(from)) parts.push(`from=${encodeURIComponent(e164(from))}`);
  parts.push("action=call");
  return `openphone://dial?${parts.join("&")}`;
}

/** Opens a text to `to` in the Quo phone app, from the sales line, with the body filled in. */
export function quoTextUrl(to: string, body?: string, from: string = QUO_LINE): string {
  const parts = [`number=${encodeURIComponent(e164(to) || to)}`];
  if (e164(from)) parts.push(`from=${encodeURIComponent(e164(from))}`);
  if (body) parts.push(`text=${encodeURIComponent(body)}`);
  return `openphone://message?${parts.join("&")}`;
}

/** Next action a text from a lead puts on an open lead. */
export const TEXT_REPLY_ACTION = "Reply to their text";
/** Next action a missed call from a lead puts on an open lead. */
export const CALL_BACK_ACTION = "Call them back";

export const QUO_TEXT_MAX = 300;

function clip(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

/** What one Quo webhook event means for a lead, or null when it means nothing. */
export interface QuoLeadEvent {
  /** The lead's number (the other party), as Quo sent it. */
  phone: string;
  entry: LeadActivity;
  /** Next action it puts on an open lead, if any. */
  nextAction?: string;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");

function minutes(sec: unknown): string {
  const n = Number(sec);
  if (!Number.isFinite(n) || n <= 0) return "";
  const m = Math.max(1, Math.round(n / 60));
  return `${m} min`;
}

/**
 * The history line for a Quo webhook event (API version 2026-03-30 payloads):
 * - message.received: the lead texted the sales line.
 * - call.completed, incoming: the lead called (answered, or missed / voicemail).
 * Everything else (our own outgoing calls, other events) is ignored: those
 * are logged by hand from the Call and Text windows.
 */
export function quoEventEntry(event: unknown, nowIso: string): QuoLeadEvent | null {
  const e = obj(event);
  const type = str(e.type);
  const data = obj(e.data);
  const r = obj(data.resource);
  const ctx = obj(data.context);
  const ts = str(r.createdAt) || str(e.createdAt) || nowIso;

  if (type === "message.received") {
    if (str(r.direction) && str(r.direction) !== "incoming") return null;
    const phone = str(ctx.senderIdentifier);
    if (!phoneKey(phone)) return null;
    const text = clip(str(r.text), QUO_TEXT_MAX);
    const media = Array.isArray(r.media) && r.media.length ? ` (${r.media.length} photo${r.media.length > 1 ? "s" : ""})` : "";
    return {
      phone,
      nextAction: TEXT_REPLY_ACTION,
      entry: { ts, type: "text", dir: "in", via: "quo", text: `Texted us: "${text || "(no text)"}"${media}` },
    };
  }

  if (type === "call.completed") {
    if (str(r.direction) !== "incoming") return null;
    const ext = obj(ctx.participants).external;
    const phone = Array.isArray(ext) ? ext.map(str).find((p) => phoneKey(p)) || "" : "";
    if (!phone) return null;
    const status = str(r.status);
    if (status === "answered") {
      const len = minutes(r.duration);
      return { phone, entry: { ts, type: "call", dir: "in", via: "quo", text: `Called us (answered${len ? `, ${len}` : ""})` } };
    }
    const vm = r.hasVoicemail === true;
    return {
      phone,
      nextAction: CALL_BACK_ACTION,
      entry: { ts, type: "call", dir: "in", via: "quo", text: vm ? "Called us, missed, left a voicemail" : "Called us, missed, no voicemail" },
    };
  }

  return null;
}

/**
 * Lead fields the event sets besides the history line: an open or long-term
 * lead gets the event's next action for today (the save rules would otherwise
 * put the general "reply to them" there). Won and closed leads are only logged.
 */
export function quoPatch(fresh: Pick<Lead, "stage">, ev: QuoLeadEvent, today: string): Partial<Lead> {
  if (!ev.nextAction || !DUE_STAGES.includes(fresh.stage as LeadStage)) return {};
  return { nextAction: ev.nextAction, nextActionAt: today };
}

export type LeadForPhoneMatch = Pick<Lead, "id" | "email" | "stage"> & Partial<Pick<Lead, "isAccount" | "updatedAt" | "name" | "phone">>;

/** Last-10-digits phone -> the leads that have it. */
export function buildPhoneIndex<T extends LeadForPhoneMatch>(leads: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const l of leads) {
    const k = phoneKey(String(l.phone || ""));
    if (!k) continue;
    const list = out.get(k);
    if (list) list.push(l);
    else out.set(k, [l]);
  }
  return out;
}
