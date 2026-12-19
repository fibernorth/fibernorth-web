import { NextResponse } from "next/server";
import { verifyQuoSignature } from "@/lib/quo-signature";
import { handleQuoEvent } from "@/services/quo-webhook";

// Quo (the sales line) posts message.received and call.completed here
// (src/services/quo-webhook.ts). Every delivery must carry Quo's signature,
// made with the webhook's signing secret, kept in the QUO_WEBHOOK_SECRET
// App Hosting secret. Without that secret set, nothing is accepted.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const secret = process.env.QUO_WEBHOOK_SECRET || "";
  if (!secret) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  const body = await request.text();
  const id = request.headers.get("webhook-id");
  const ok = verifyQuoSignature({
    secret,
    id,
    timestamp: request.headers.get("webhook-timestamp"),
    signature: request.headers.get("webhook-signature"),
    body,
    nowSec: Math.floor(Date.now() / 1000),
  });
  if (!ok || !id) return NextResponse.json({ error: "bad_signature" }, { status: 401 });

  let event: unknown;
  try {
    event = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "bad_body" }, { status: 400 });
  }
  if (!/^[A-Za-z0-9_.:-]{1,128}$/.test(id)) return NextResponse.json({ error: "bad_id" }, { status: 400 });

  try {
    return NextResponse.json(await handleQuoEvent(id, event));
  } catch (e) {
    console.error("quo webhook failed:", e);
    // Non-2xx: Quo retries later.
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
