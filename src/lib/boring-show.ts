// "A Very Boring Show": the cartoon series that follows one real job from the
// first call to the finished yard. An episode shows on the site only once it
// has a YouTube id, and until the first one does, the page is a 404 and
// nothing on the site links to it. To add an episode: post it on YouTube, put
// its poster in public/images/show/, then fill in youtubeId and poster here.

export interface ShowEpisode {
  number: number;
  title: string;
  /** What a homeowner learns from it, in a sentence or two. */
  lesson: string;
  /** The part after youtube.com/shorts/ or watch?v=. Null until it is public. */
  youtubeId: string | null;
  /** 720x1280 still from the episode. */
  poster: string | null;
  length?: string;
}

export interface PostedEpisode extends ShowEpisode {
  youtubeId: string;
  poster: string;
}

export const SHOW_PATH = "/very-boring-show";

export const SHOW_EPISODES: ShowEpisode[] = [
  {
    number: 1,
    title: "The Call",
    lesson:
      "Robin's garden only got water through a string of hoses, and there was a concrete driveway in the way. Here's how a line gets under it without a trench, and the three things we ask when you call.",
    youtubeId: "Pqz89lUwzR4",
    poster: "/images/show/episode-1.jpg",
    length: "1 minute",
  },
  {
    number: 2,
    title: "Miss Dig",
    lesson: "What the paint and flags in your yard mean.",
    youtubeId: "AOkiAajp2zk",
    poster: "/images/show/episode-2.jpg",
  },
  {
    number: 3,
    title: "Two Small Holes",
    lesson: "Drill day, and where the rig sits.",
    youtubeId: "X3Z5X3Fec5U",
    poster: "/images/show/episode-3.jpg",
  },
  {
    number: 4,
    title: "The Steering Part",
    lesson: "How you steer a drill you can't see.",
    youtubeId: "GBseuK2g3do",
    poster: "/images/show/episode-4.jpg",
  },
  {
    number: 5,
    title: "The Pull",
    lesson: "The pipe goes in on the way back.",
    youtubeId: null,
    poster: null,
  },
  {
    number: 6,
    title: "Nothing to See",
    lesson: "The holes get filled and we go home.",
    youtubeId: null,
    poster: null,
  },
];

export function postedEpisodes(
  episodes: ShowEpisode[] = SHOW_EPISODES
): PostedEpisode[] {
  return episodes.filter(
    (e): e is PostedEpisode => Boolean(e.youtubeId && e.poster)
  );
}

export const SHOW_IS_LIVE = postedEpisodes().length > 0;

export const SHOW_CREW = [
  { name: "Gnorm", role: "Yard boss. Nobody appointed him.", image: "/images/show/gnorm.jpg" },
  { name: "Doug", role: "Lives where we drill. Hates trenches.", image: "/images/show/doug.jpg" },
  { name: "Maddy", role: "Answers the phone. Free estimates.", image: "/images/show/maddy.jpg" },
  { name: "Sandy Pitts", role: "Digs the small holes. By hand.", image: "/images/show/sandy.jpg" },
  { name: "Rod Turner", role: "Runs the drill. Turns the rod.", image: "/images/show/rod.jpg" },
  { name: "Seymour Below", role: "Tracks the drill head from up top.", image: "/images/show/seymour.jpg" },
];
