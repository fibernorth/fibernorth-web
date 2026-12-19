"use client";

import { useEffect, useState } from "react";
import { QUO_LINE, quoDialUrl, quoTextUrl } from "@/lib/quo";
import { smsUrl } from "@/lib/leads";

/** A phone or tablet (Quo's deep links work in its mobile apps only). */
function onPhone(): boolean {
  if (typeof window === "undefined") return false;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || Boolean(window.matchMedia?.("(pointer: coarse)").matches);
}

/**
 * Links for the lead card's Call and Text buttons: on a phone, once the Quo
 * sales line is set (QUO_LINE), they open the Quo app so the customer sees
 * the FiberNorth number; otherwise the phone's own dialer and Messages, as
 * before. Decided after mount so the server render and the first client
 * render match.
 */
export function useQuoLinks() {
  const [phone, setPhone] = useState(false);
  useEffect(() => setPhone(onPhone()), []);
  const quo = Boolean(QUO_LINE) && phone;
  return {
    quo,
    callUrl: (to: string) => (quo ? quoDialUrl(to) : `tel:${to.replace(/[^\d+]/g, "")}`),
    textUrl: (to: string, body?: string) => (quo ? quoTextUrl(to, body) : smsUrl(to, body)),
  };
}
