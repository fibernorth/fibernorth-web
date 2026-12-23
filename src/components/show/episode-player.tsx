"use client";

import { useState } from "react";
import Image from "next/image";
import { Play } from "lucide-react";
import type { PostedEpisode } from "@/lib/boring-show";

/** A still until it's pressed, so YouTube loads nothing for people who don't watch. */
export function EpisodePlayer({ episode }: { episode: PostedEpisode }) {
  const [playing, setPlaying] = useState(false);
  const name = `Episode ${episode.number}: ${episode.title}`;

  return (
    <div className="relative w-full max-w-[360px] aspect-[9/16] rounded-lg overflow-hidden bg-black">
      {playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${episode.youtubeId}?autoplay=1&playsinline=1&rel=0`}
          title={name}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute inset-0 h-full w-full"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label={`Play ${name}`}
          className="group absolute inset-0"
        >
          <Image
            src={episode.poster}
            alt=""
            fill
            sizes="360px"
            className="object-cover"
          />
          <span className="absolute bottom-4 left-4 flex items-center gap-2 rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground group-hover:bg-primary/90">
            <Play className="h-4 w-4 fill-current" />
            Play
          </span>
        </button>
      )}
    </div>
  );
}
