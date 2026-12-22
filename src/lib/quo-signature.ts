// Quo webhook signatures (Standard Webhooks scheme, API version 2026-03-30):
// headers webhook-id, webhook-timestamp (Unix seconds) and webhook-signature
// ("v1,<base64>" entries, space separated). The signature is HMAC-SHA256 over
// "{webhook-id}.{webhook-timestamp}.{raw body}" with the signing secret
// (strip "whsec_", base64-decode the rest), base64-encoded. Server only.

import { createHmac, timingSafeEqual } from "node:crypto";

/** Deliveries signed more than this far from now are refused. */
export const QUO_TOLERANCE_SEC = 5 * 60;

export function quoSecretKey(secret: string): Buffer {
  const s = secret.trim();
  return s.startsWith("whsec_") ? Buffer.from(s.slice(6), "base64") : Buffer.from(s, "utf8");
}

export function quoSign(secret: string, id: string, timestamp: string, body: string): string {
  return createHmac("sha256", quoSecretKey(secret)).update(`${id}.${timestamp}.${body}`).digest("base64");
}

export function verifyQuoSignature(opts: {
  secret: string;
  id: string | null;
  timestamp: string | null;
  signature: string | null;
  body: string;
  nowSec: number;
}): boolean {
  const { secret, id, timestamp, signature, body, nowSec } = opts;
  if (!secret || !id || !timestamp || !signature) return false;
  if (!/^\d+$/.test(timestamp) || Math.abs(nowSec - Number(timestamp)) > QUO_TOLERANCE_SEC) return false;
  const want = Buffer.from(quoSign(secret, id, timestamp, body));
  return signature
    .split(" ")
    .map((s) => s.trim())
    .filter((s) => s.startsWith("v1,"))
    .some((s) => {
      const got = Buffer.from(s.slice(3));
      return got.length === want.length && timingSafeEqual(got, want);
    });
}
