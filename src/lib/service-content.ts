// Per-service landing page content. seoTitle/metaDescription are written in
// the customer's language (trench/dig/bury), not industry jargon — these pages
// are the landing targets for search ads.
//
// Offer facts (do not embellish): typical bore up to 150 ft ~$3,000, pipe always extra, done in a day
// or less; trench equivalent realistically $2,300–$6,000 plus restoration;
// bore price is roughly the same at nearly any depth; free estimates, usually
// usually bored within a week of the go-ahead (MISS DIG needs 3+ business days); fully licensed & insured.
export interface ServiceFaq {
  question: string;
  answer: string;
}

export interface ServiceDetail {
  seoTitle: string;
  metaDescription: string;
  headline: string;
  description: string;
  features: string[];
  faqs: ServiceFaq[];
}

export const SERVICE_DETAILS: Record<string, ServiceDetail> = {
  "water-lines": {
    seoTitle: "Bury a Water Line Without Trenching | Northern Michigan",
    metaDescription:
      "Run a water line to a garage, pole barn or outbuilding without trenching. Directional drilling, no torn-up yard, done in a day. Free Northern MI quotes.",
    headline: "Bury a Water Line Without the Trench",
    description:
      "We bore water lines from the well to the house, and out to garages, pole barns, and new houses. If the line you have is failing, we can put a new one in. There's a small pit at each end and no trench in between.",
    features: [
      "Residential water line extensions",
      "Well line connections to new structures",
      "Water main connections",
      "Service lines under driveways and roads",
    ],
    faqs: [
      {
        question: "How deep does the water line go?",
        answer:
          "Below the frost line, so it won't freeze in a Northern Michigan winter. Up here that's 42 to 72 inches deep. Going that deep doesn't change our price much.",
      },
      {
        question: "What does it cost?",
        answer:
          "A typical bore up to 150 ft is about $3,000 plus the pipe, done in a day or less. Trenching the same run realistically lands between $2,300 and $6,000 once you count hauling, backfill, and putting the yard back, and the pipe is extra there too. Free estimates, no obligation.",
      },
      {
        question: "Will it tear up my lawn?",
        answer:
          "No. We dig a small pit at each end of the run and bore between them. The grass, trees, and driveway in the middle stay exactly as they are.",
      },
    ],
  },
  septic: {
    seoTitle: "Septic Line Boring, No Trench | Northern Michigan",
    metaDescription:
      "Septic lines and pump-up systems put in by directional drilling, with no open trench across your property. We work with your septic installer. Northern MI.",
    headline: "Septic Lines Without a Trench Across the Property",
    description:
      "We bore septic lines and pump-up lines. Your septic installer tells us where the line goes and we put it there.",
    features: [
      "Septic tank to drain field connections",
      "Pump-up system installations",
      "Septic line replacements",
      "Force main installations",
    ],
    faqs: [
      {
        question: "Will you hit my tank, drain field, or other buried lines?",
        answer:
          "We take care not to. MISS DIG marks the public lines before we start. We trace the private lines we cross, if they have a wire to follow, and we dig down by hand to uncover what we have to drill close to.",
      },
      {
        question: "Do you work with my septic installer?",
        answer:
          "Yes, that's the normal arrangement. Your installer designs the system and makes the connections; we put the line in the ground where the design says it goes.",
      },
      {
        question: "What does it cost?",
        answer:
          "A typical bore up to 150 ft is about $3,000 plus the pipe, done in a day or less. Trenching the same run realistically lands between $2,300 and $6,000 once the yard is put back, and the pipe is extra there too. Free estimates, no obligation.",
      },
    ],
  },
  drainage: {
    seoTitle: "Bury Downspouts & Drain Lines | Northern Michigan",
    metaDescription:
      "Buried downspouts, foundation drains and yard drainage installed by directional drilling, not trenching. Water moves away and your lawn stays untouched.",
    headline: "Bury Downspouts and Drain Lines Without a Trench",
    description:
      "Water pooling against your foundation or standing in the yard? We bury downspouts, French drains, and foundation drains underground so water goes where it should. We bore them, so the lawn doesn't get dug up.",
    features: [
      "Foundation drainage systems",
      "Yard drains",
      "Downspout underground routing",
      "French drain installations",
    ],
    faqs: [
      {
        question: "Will buried downspouts freeze or clog?",
        answer:
          "If the line has enough fall, the water keeps moving and it's less likely to freeze or plug up. We bore at a consistent depth and grade instead of hand-digging a shallow run that settles.",
      },
      {
        question: "Where does the water actually go?",
        answer:
          "Away from the building: to a daylight outlet downhill, a dry well, or wherever your property allows. We walk the site during the free estimate and tell you what will work before you spend a dime.",
      },
      {
        question: "Will you dig up my yard to fix my yard?",
        answer:
          "No. We dig a small pit at each end and bore between them.",
      },
    ],
  },
  power: {
    seoTitle: "Run Power to a Pole Barn, No Trench | Northern MI",
    metaDescription:
      "Bury electrical conduit to a garage, pole barn, shop or generator by directional drilling. No trench. Your electrician pulls wire. Free Northern MI quotes.",
    headline: "Run Power to Any Building Without a Trench",
    description:
      "Power to your pole barn, shop, garage, or generator, without a trench cut across your property. We bore the conduit underground; your electrician pulls the wire and makes the connections.",
    features: [
      "Power conduit to outbuildings",
      "Underground service entrances",
      "Conduit under driveways and roads",
      "Generator transfer switch connections",
    ],
    faqs: [
      {
        question: "How deep does electrical conduit need to be?",
        answer:
          "Deep enough to meet code, which your electrician will confirm for your setup. Going deeper doesn't raise the price the way it does with a trench, so there's no reason to cut corners on depth.",
      },
      {
        question: "What does it cost?",
        answer:
          "A typical bore up to 150 ft runs about $3,000 plus the conduit, done in a day or less. That's usually in the same range as trenching once you add excavation, backfill, and reseeding, minus the months of regrowth.",
      },
      {
        question: "Do I still need an electrician?",
        answer:
          "Yes. We install the conduit from your service to the building; your licensed electrician pulls the wire and handles the hookups. We'll coordinate timing with them.",
      },
    ],
  },
  gas: {
    seoTitle: "Bury a Gas or Propane Line, No Trench | Northern MI",
    metaDescription:
      "Gas and propane lines run to garages, pole barns, generators and pool heaters by directional drilling, with no open trench. Northern Michigan, free estimates.",
    headline: "Gas and Propane Lines Without a Trench",
    description:
      "Propane or natural gas to a garage, pole barn, generator, or pool heater. We bore the line underground from your meter or tank to wherever you need it, without an open trench through the yard.",
    features: [
      "Propane line extensions",
      "Natural gas service lines",
      "Gas line to outbuildings",
      "New construction gas service",
    ],
    faqs: [
      {
        question: "Is boring safe near my other buried lines?",
        answer:
          "Safer than blind digging. MISS DIG 811 marks the utilities before any job starts, we keep a locating specialist on staff, and we dig down by hand to see any line we have to cross.",
      },
      {
        question: "Who makes the gas connections?",
        answer:
          "Your licensed gas fitter or propane supplier handles the hookups at both ends. We put the line or conduit in the ground where it needs to be and coordinate scheduling with them.",
      },
      {
        question: "What does it cost?",
        answer:
          "A typical bore up to 150 ft is about $3,000 plus the pipe, done in a day or less. A bore costs about the same at nearly any depth, so the line goes as deep as it should without the price climbing.",
      },
    ],
  },
  irrigation: {
    seoTitle: "Irrigation Line Installation, No Trench | Northern MI",
    metaDescription:
      "Irrigation mains for farms, golf courses, and large properties installed by directional boring. Long runs, with no trench across the field or fairway.",
    headline: "Long Irrigation Runs Without Tearing Up the Ground",
    description:
      "Irrigation mains for farms, golf courses, sports fields, and large properties. We have five drills and can handle long runs. You can keep working while we're there.",
    features: [
      "Agricultural irrigation mains",
      "Golf course irrigation",
      "Sports field irrigation",
      "Large property sprinkler mains",
    ],
    faqs: [
      {
        question: "Can you handle long runs and large pipe?",
        answer:
          "Yes. Long runs are what directional drills are built for, and we run five of them. 6 inch is commonly the largest pipe we pull, and we can do bigger. Mains for farms and courses are routine work for us.",
      },
      {
        question: "Will you disrupt my operation?",
        answer:
          "Not much. We need room for the drill and a pit at each end. The ground in between stays open to work or play on.",
      },
      {
        question: "What does it cost?",
        answer:
          "Length and ground conditions drive the price, so we quote each job. Free estimates, no obligation, and work is usually bored within a week of your go-ahead, after MISS DIG marking (at least 3 business days).",
      },
    ],
  },
  fiber: {
    seoTitle: "Bury Internet Cable to a Pole Barn | Northern MI",
    metaDescription:
      "Bury internet, ethernet, fiber or Starlink cable from the house to a pole barn or shop by directional drilling. No trench. Northern Michigan.",
    headline: "Internet to Your Pole Barn, With the Cable Buried",
    description:
      "Want real internet in the pole barn or shop? We bore fiber, ethernet, or Starlink cable underground from the house to any building on the property. Full speed at the far end, no trench through the yard.",
    features: [
      "Fiber to pole barns and shops",
      "Cable/ethernet to outbuildings",
      "Conduit for future runs",
      "Multi-building connections",
    ],
    faqs: [
      {
        question: "Why not just use a Wi-Fi extender?",
        answer:
          "Wi-Fi gets weak over distance and through walls. With a buried line, the internet in the barn is as fast as it is in the house.",
      },
      {
        question: "What does it cost?",
        answer:
          "A typical bore up to 150 ft is about $3,000 plus the conduit or cable, done in a day or less. Ask us about adding a spare conduit in the same bore for future runs.",
      },
      {
        question: "Will my lawn or driveway be torn up?",
        answer:
          "No. We bore under all of it, lawn and driveway included, from a small pit at each end.",
      },
    ],
  },
  "culvert-driveway": {
    seoTitle: "Bore Under a Driveway or Road | Northern Michigan",
    metaDescription:
      "Get a pipe, wire, or conduit under your driveway, sidewalk, or road without saw-cutting it. Directional boring goes underneath and leaves it untouched.",
    headline: "Boring Under a Driveway or Road",
    description:
      "Need a pipe, wire, or conduit on the other side of a driveway, road, or sidewalk? We bore underneath it, so nobody has to cut the pavement and patch it.",
    features: [
      "Driveway crossings",
      "Road crossings",
      "Culvert installations",
      "Sidewalk and patio crossings",
    ],
    faqs: [
      {
        question: "Will boring crack or settle my driveway?",
        answer:
          "No. The drill runs well below the surface at a depth matched to the crossing, so the driveway above is never disturbed.",
      },
      {
        question: "How does it work without digging?",
        answer:
          "A small pit on each side of the driveway. The drill steers underneath, we pull the pipe or conduit back through, and we close up the pits. Crossings are done in a day or less.",
      },
      {
        question: "What does it cost?",
        answer:
          "Short crossings are some of the simplest work we do, and boring usually beats saw-cutting, excavation, and a new asphalt patch on price. Free estimates, no obligation.",
      },
    ],
  },
};
