import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SHOW_CREW, SHOW_EPISODES, postedEpisodes } from "./boring-show";

const inPublic = (p: string) => existsSync(join(process.cwd(), "public", p));

describe("A Very Boring Show", () => {
  it("shows only episodes that are on YouTube and have a poster", () => {
    const [one, two] = SHOW_EPISODES;
    const list = [
      { ...one, youtubeId: "abcdefghijk", poster: "/a.jpg" },
      { ...two, youtubeId: null, poster: "/b.jpg" },
      { ...two, youtubeId: "abcdefghijk", poster: null },
    ];
    expect(postedEpisodes(list).map((e) => e.number)).toEqual([1]);
  });

  it("uses bare YouTube ids, not links", () => {
    for (const e of SHOW_EPISODES) {
      if (e.youtubeId) expect(e.youtubeId).toMatch(/^[\w-]{11}$/);
    }
  });

  it("has every picture it names", () => {
    for (const e of SHOW_EPISODES) if (e.poster) expect(inPublic(e.poster)).toBe(true);
    for (const c of SHOW_CREW) expect(inPublic(c.image)).toBe(true);
  });
});
