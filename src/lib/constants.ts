export const SERVICES = [
  {
    name: "Water Lines",
    slug: "water-lines",
    icon: "Droplets",
    shortDescription: "Water out to the garage, the pole barn, or a new house.",
  },
  {
    name: "Septic Lines",
    slug: "septic",
    icon: "Container",
    shortDescription: "Septic lines and pump-up systems, drilled under the lawn.",
  },
  {
    name: "Drainage",
    slug: "drainage",
    icon: "CloudRain",
    shortDescription: "Downspouts, French drains, and foundation drains, run underground and away from the building.",
  },
  {
    name: "Power Lines",
    slug: "power",
    icon: "Zap",
    shortDescription: "Conduit out to the barn, shop, or garage. Your electrician pulls the wire.",
  },
  {
    name: "Gas Lines",
    slug: "gas",
    icon: "Flame",
    shortDescription: "Propane and natural gas lines, for a house or a business.",
  },
  {
    name: "Irrigation",
    slug: "irrigation",
    icon: "Sprout",
    shortDescription: "Irrigation line installation for farms, golf courses, and large properties.",
  },
  {
    name: "Fiber & Cable to Outbuildings",
    slug: "fiber",
    icon: "Wifi",
    shortDescription: "Internet from the house out to the pole barn or shop.",
  },
  {
    name: "Culvert & Driveway Boring",
    slug: "culvert-driveway",
    icon: "Route",
    shortDescription: "A pipe or wire under the driveway or road, without cutting it.",
  },
] as const;

export const FLEET = [
  { year: 2024, manufacturer: "Vermeer", model: "10x15", capability: "Small residential bores in tight spaces" },
  { year: 2018, manufacturer: "Vermeer", model: "20x22", capability: "Mid-size utility and residential boring" },
  { year: 2019, manufacturer: "Vermeer", model: "20x22", capability: "Mid-size utility and residential boring" },
  { year: 2017, manufacturer: "Vermeer", model: "23x30", capability: "Large utility and commercial boring" },
  { year: 2024, manufacturer: "Vermeer", model: "23x30", capability: "Large utility and commercial boring" },
  { year: 0, manufacturer: "Vermeer", model: "1250", capability: "Vibratory plow for direct-bury installations" },
  { year: 0, manufacturer: "Kubota", model: "KX057", capability: "Excavation, bore pits, and restoration" },
  { year: 0, manufacturer: "Kubota", model: "KX040", capability: "Compact excavation and site work" },
  { year: 0, manufacturer: "Yanmar", model: "SV40", capability: "Compact excavation and site work" },
  { year: 0, manufacturer: "Kubota", model: "SVL75-3", capability: "Track loader for material handling and site prep" },
  { year: 0, manufacturer: "Vermeer", model: "Hydrovac Trailer", capability: "Hydro excavation" },
] as const;

export const TEAM = [
  { name: "Bill Gaylord", title: "President", sortOrder: 0 },
  { name: "Chris Tobian", title: "Supervisor", sortOrder: 1 },
  { name: "Kono Boerma", title: "Foreman", sortOrder: 2 },
  { name: "Troy Talentino", title: "Foreman", sortOrder: 3 },
] as const;

export const COMPANY = {
  name: "FiberNorth Underground",
  legalName: "FiberNorth, Inc.",
  phone: "(231) 264-0757",
  email: "office@fibernorth.com",
  address: "6227 Arnold Rd",
  poBox: "PO Box 245",
  city: "Williamsburg",
  state: "MI",
  zip: "49690",
  tagline: "We Bore So You Don't Have to Dig",
  // Swap for the Indeed company profile URL (indeed.com/cmp/...) once claimed
  indeedUrl:
    "https://www.indeed.com/jobs?q=FiberNorth+Underground&l=Williamsburg%2C+MI",
  hours: {
    "Monday": "7:00 AM - 2:00 PM",
    "Tuesday": "7:00 AM - 2:00 PM",
    "Wednesday": "7:00 AM - 2:00 PM",
    "Thursday": "7:00 AM - 2:00 PM",
    "Friday": "7:00 AM - 2:00 PM",
    "Saturday": "Closed",
    "Sunday": "Closed",
  },
  centerCoords: { lat: 44.7631, lng: -85.3935 },
} as const;

// Towns listed on /service-area. Primary = within about an hour of
// Williamsburg; extended = 1-2 hours, small travel charge.
/** The counties FiberNorth focuses on (Bill, Oct 30, 2026). */
export const SERVICE_COUNTIES = ["Grand Traverse", "Leelanau", "Antrim", "Kalkaska", "Benzie", "Wexford"] as const;

export const SERVICE_AREA_PRIMARY = [
  "Traverse City",
  "Williamsburg",
  "Elk Rapids",
  "Suttons Bay",
  "Leland",
  "Interlochen",
  "Kingsley",
  "Kalkaska",
  "Acme",
  "Bellaire",
  "Mancelona",
  "Lake Ann",
] as const;

export const SERVICE_AREA_EXTENDED = [
  "Petoskey",
  "Charlevoix",
  "Boyne City",
  "Gaylord",
  "Cadillac",
  "Manistee",
  "Frankfort",
  "Beulah",
  "Grayling",
  "Houghton Lake",
  "Reed City",
  "Big Rapids",
] as const;

export const TRUST_SIGNALS = [
  { icon: "Shield", text: "Fully Licensed & Insured" },
  { icon: "MapPin", text: "MISS DIG 811 Compliant" },
  { icon: "Radar", text: "Locating Specialist on Staff" },
  { icon: "FileText", text: "Free Estimates" },
] as const;
