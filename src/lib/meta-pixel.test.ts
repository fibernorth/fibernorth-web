import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it } from "vitest";
import { fbqTrack, META_PIXEL_ID, META_PIXEL_SNIPPET } from "@/lib/meta-pixel";

const g = globalThis as { fbq?: unknown };

afterEach(() => {
  delete g.fbq;
});

describe("fbqTrack", () => {
  it("sends the event with only what it was given", () => {
    const calls: unknown[][] = [];
    g.fbq = (...args: unknown[]) => calls.push(args);
    fbqTrack("Lead", { content_name: "quote_request" });
    expect(calls).toEqual([["track", "Lead", { content_name: "quote_request" }]]);
  });

  it("never breaks a form when the pixel is missing or throws", () => {
    expect(() => fbqTrack("Lead")).not.toThrow();
    g.fbq = () => {
      throw new Error("blocked");
    };
    expect(() => fbqTrack("Lead")).not.toThrow();
  });
});

describe("the page snippet", () => {
  it("turns automatic collection off, sends no customer details, then one page view", () => {
    const added: { src?: string; async?: boolean }[] = [];
    const window: Record<string, unknown> = {};
    const document = {
      createElement: () => ({}),
      getElementsByTagName: () => [{ parentNode: { insertBefore: (el: { src?: string }) => added.push(el) } }],
    };
    // In a browser, window.fbq is also the bare name fbq.
    const context: Record<string, unknown> = { window, document };
    Object.defineProperty(context, "fbq", { get: () => window.fbq });
    runInNewContext(META_PIXEL_SNIPPET, context);

    expect(added.map((s) => s.src)).toEqual(["https://connect.facebook.net/en_US/fbevents.js"]);
    const queue = (window.fbq as { queue: ArrayLike<unknown>[] }).queue;
    expect(Array.from(queue, (args) => Array.from(args))).toEqual([
      ["set", "autoConfig", false, META_PIXEL_ID],
      ["init", META_PIXEL_ID],
      ["track", "PageView"],
    ]);
  });
});
