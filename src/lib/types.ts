import type { BoreOnEvent, BoreOnReadbackResult, BoreOnStatus } from "@/lib/bore-on/types";

export interface Service {
  id: string;
  name: string;
  slug: string;
  description: string;
  shortDescription: string;
  icon: string;
  features: string[];
  image: string;
  sortOrder: number;
  isActive: boolean;
}

export interface Project {
  id: string;
  title: string;
  description: string;
  category: string;
  images: string[];
  location: string;
  date: string;
  isPublished: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface MajorProject {
  id: string;
  title: string;
  client: string;
  description: string;
  images: string[];
  scope: string;
  duration: string;
  location: string;
  isPublished: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface Equipment {
  id: string;
  name: string;
  year: number;
  model: string;
  manufacturer: string;
  capability: string;
  description: string;
  image: string;
  isActive: boolean;
  sortOrder: number;
}

export interface TeamMember {
  id: string;
  name: string;
  title: string;
  bio: string;
  photo: string;
  sortOrder: number;
  isActive: boolean;
}

export interface BlogPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverImage: string;
  author: string;
  tags: string[];
  category: string;
  isPublished: boolean;
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
  metaTitle: string;
  metaDescription: string;
}

export interface Testimonial {
  id: string;
  name: string;
  location: string;
  text: string;
  rating: number;
  projectType: string;
  isVisible: boolean;
  createdAt: string;
}

export interface JobPosting {
  id: string;
  title: string;
  payRange: string;
  season: string;
  schedule: string;
  duties: string[];
  requirements: string[];
  type: "full-time" | "seasonal" | "part-time";
  indeedUrl?: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface QuoteRequest {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  serviceType: string;
  description: string;
  urgency: "flexible" | "soon" | "urgent";
  mapAnnotation: MapAnnotation | null;
  mapImageUrl: string;
  propertyPhotos: string[];
  howHeard: string;
  soilType?: string;
  quotedPrice?: number | null; // grand total worked up in the admin quote workbench
  quoteLines?: QuoteLine[] | null; // itemized work + materials behind quotedPrice
  // Price rules (src/lib/quote-rules.ts), set by the workbench save.
  /** Crew size the labor was priced for. */
  people?: number;
  /** Days on site the labor was priced for. */
  days?: number;
  /** Footage of each bore line priced (from the drawing or typed). */
  lineFeet?: number[];
  /**
   * Why the quote's labor needs the owner's OK ("Below the price rules: ...",
   * "Under $1,250 per man-day"), or "" when it meets the rules. Set on every
   * workbench save and Bore-ON re-price.
   */
  needsApprovalReason?: string;
  status: "new" | "contacted" | "quoted" | "closed";
  createdAt: string;
  updatedAt?: string;
  notes: string;
  // Lead link (two-way with Lead.quoteId)
  leadId?: string;
  origin?: "website" | "lead";
  // Proposal / estimate lifecycle
  estimateStatus?: EstimateStatus;
  /** The job was marked done on its lead (YYYY-MM-DD): the quote is Finished. */
  jobDoneAt?: string;
  version?: number; // last sent version, 0 = never sent
  proposalId?: string; // token of the latest sent proposal
  sentAt?: string;
  /** Total of the version the customer was sent (quotedPrice moves on with edits). */
  sentTotal?: number;
  /** Version number sentTotal belongs to. */
  sentVersion?: number;
  /** First time the customer opened the current version. */
  viewedAt?: string;
  /** Opens of the current version (reset on every send). */
  viewCount?: number;
  lastViewedAt?: string;
  acceptedAt?: string;
  declinedAt?: string;
  expiresAt?: string;
  scopeText?: string;
  /**
   * When something the customer sees (price, lines, drawing, scope, contact
   * details) last changed. Unlike updatedAt it is not bumped by a save with
   * no changes, so it decides whether a sent quote needs a revision.
   */
  contentChangedAt?: string;
  /** The last quote email we tried to send: who, when, which version, and Resend's id or the error. */
  lastEmail?: { to: string; at: string; version: number; id?: string; error?: string; bcc?: string[] };
  // Bore-ON Design Center link (see src/lib/bore-on). Set by the push route
  // and the signed callback; boreOnResult is Bore-ON's readback verbatim.
  boreOnUrl?: string;
  boreOnDesignId?: string;
  boreOnPushedAt?: string;
  boreOnWarnings?: Array<{ code: string; message: string }>;
  boreOnStatus?: BoreOnStatus;
  boreOnEvent?: BoreOnEvent;
  boreOnUpdatedAt?: string;
  boreOnDeliveryId?: string;
  boreOnResult?: BoreOnReadbackResult | null;
  boreOnPlanImageUrl?: string | null;
  /** When the callback last rewrote quoteLines/quotedPrice from the design. */
  boreOnRepricedAt?: string;
  /**
   * What the last Bore-ON re-price replaced, for "Put back previous Bore-ON
   * prices". previousRepricedAt is when that re-price happened (it set
   * contentChangedAt to the same time, so a later edit shows as a newer
   * contentChangedAt and the put-back is refused).
   */
  previousQuoteLines?: QuoteLine[] | null;
  previousTotal?: number | null;
  previousRepricedAt?: string;
  /** When the previous prices were last put back. */
  boreOnRestoredAt?: string;
  // QuickBooks Online estimate (src/services/quickbooks.ts). Set by the
  // server only; a re-send updates this estimate instead of making another.
  qboEstimateId?: string;
  qboDocNumber?: string;
  qboCustomerId?: string;
  qboUrl?: string;
  qboSentAt?: string;
  /** The last send's error, cleared when a send works. */
  qboError?: string;
  qboErrorAt?: string;
  /** A send in progress (a short lock so two clicks make one estimate). */
  qboSendingAt?: string;
  // Approval queue (src/lib/roles.ts approvalReason, src/actions/quotes.ts).
  // needsApprovalReason (above, from the price rules): when set, a sales
  // account's send waits for an approver even with training mode off.
  /** pending: submitted, waiting; returned: sent back with a note; approved: sent by an approver. */
  approvalStatus?: "pending" | "approved" | "returned";
  /** Why it waits (training mode or needsApprovalReason). */
  approvalReason?: string;
  submittedBy?: string;
  submittedAt?: string;
  /** The send exactly as the sales account set it up; used by Approve & send. */
  pendingSend?: { to: string; message: string; scopeText: string; validDays: number; sendEmail: boolean };
  approvedBy?: string;
  approvedAt?: string;
  returnedBy?: string;
  returnedAt?: string;
  /** The approver's note when it was sent back. */
  approvalNote?: string;
  /** Its lead is "Just mine" (owners only): hidden from everyone else. */
  leadPrivate?: boolean;
  // Options (src/lib/quote-options.ts): the same site priced more than one
  // way. optionGroup is the id of the first option's quote.
  optionGroup?: string;
  /** "Option A", or as typed ("Option B: 2 in conduit"). */
  optionLabel?: string;
  /** When the office closed this option (it stays closed until reopened). */
  optionClosedAt?: string;
  /** Who closed it (email), or "customer chose Option A" / "lead closed". */
  optionClosedBy?: string;
  /**
   * Why it was closed by the system, so the matching undo can reopen it:
   * "pick:<quoteId>" when the customer accepted another option of a pick-one
   * group, "lead" when its lead was marked Lost or Not a lead.
   */
  optionClosedFor?: string;
  /** estimateStatus before it was closed, put back on reopen. */
  statusBeforeClose?: EstimateStatus;
  /**
   * How the options in this group relate: "pick" (the customer picks one;
   * accepting one closes the rest) or "add" (add-ons: several can be
   * accepted). Missing means "pick" (Bill, Nov 2026).
   */
  optionMode?: "pick" | "add";
  // MISS DIG (src/lib/missdig.ts): set "needed" when the customer accepts,
  // "entered" once Bill puts the ticket in at missdig811.org.
  missDigStatus?: "needed" | "entered";
  missDigNeededAt?: string;
  missDigTicket?: string;
  missDigEnteredAt?: string;
  missDigEnteredBy?: string;
  /** Earliest legal dig day for the ticket (YYYY-MM-DD). */
  missDigDigDate?: string;
}

export type EstimateStatus = "draft" | "sent" | "viewed" | "accepted" | "declined" | "expired";

/**
 * An immutable snapshot of a quote as sent to the customer. Doc id is the
 * public token. Only the server reads/writes these.
 */
export interface Proposal {
  quoteId: string;
  leadId: string;
  version: number;
  /** "void": its quote was deleted; the link says so and can't be accepted. */
  status: EstimateStatus | "superseded" | "void";
  supersededBy?: string;
  /** The option this proposal is ("Option B: 2 in conduit"), when the quote has options. */
  optionLabel?: string;
  /** "pick": the customer picks one option; "add": options can be combined. */
  optionMode?: "pick" | "add";
  /** The office closed this option: the link says so and can't be accepted until it's reopened. */
  closedAt?: string;
  /** status before it was closed, put back on reopen. */
  statusBeforeClose?: Proposal["status"];
  voidedAt?: string;
  customer: { name: string; email: string; phone: string; address: string };
  /** Bill's number this customer is given (cell for ad leads, office otherwise). */
  billPhone?: string;
  scopeText: string;
  terms: string[];
  /** Wording the customer was sent (PROPOSAL_COPY_VERSION). Missing: before the pipe-is-extra wording. */
  copyVersion?: number;
  lines: QuoteLine[];
  totals: { work: number; materials: number; tax: number; total: number };
  annotation: MapAnnotation | null;
  /** Plan sheet rendered by Bore-ON Design Center, when the design was worked there. */
  planImageUrl?: string;
  sentAt: string;
  sentBy: string;
  /** The approver who let a sales account's quote go (the approval queue). */
  approvedBy?: string;
  sentTo: string;
  expiresAt: string;
  viewedAt?: string;
  viewCount?: number;
  lastViewedAt?: string;
  acceptedAt?: string;
  acceptedName?: string;
  acceptedIp?: string;
  acceptedUa?: string;
  declinedAt?: string;
  declineReason?: string;
}

// One line on a worked-up quote. Materials are subject to Michigan's 6%
// sales tax; work/labor lines are not.
export interface QuoteLine {
  description: string;
  kind: "work" | "material";
  qty: number;
  unitPrice: number;
  /** "auto" = generated (from the Bore-ON design, or the price rules when the
   *  key starts "rules:"); a re-sync replaces these and never touches a line
   *  the estimator typed or edited (absent = manual). */
  source?: "auto" | "manual";
  /** Stable id for an auto line (e.g. "bore-on:work:0", "rules:crew"). */
  key?: string;
}

export interface MapAnnotation {
  center: { lat: number; lng: number };
  zoom: number;
  markers: Array<{
    type: "well" | "septic-tank" | "septic-field" | "utility-line" | "tree-obstacle";
    position: { lat: number; lng: number };
    label?: string;
  }>;
  paths: Array<{
    // "bore-path" = the customer's new run; "existing-<service>" = a marked
    // existing utility (e.g. "existing-power"); "existing-line" = legacy.
    type: string;
    points: Array<{ lat: number; lng: number }>;
    color: string;
    /** For "bore-path": what goes in this run (water, power, fiber...). */
    service?: string;
  }>;
  polygons: Array<{
    type: "septic-field";
    points: Array<{ lat: number; lng: number }>;
  }>;
  // v2 fields (Leaflet quote-map tool). Optional so legacy stored
  // annotations keep parsing. This block is the seed data for automated
  // quoting: run footage x service x pipe size.
  labels?: Array<{ position: { lat: number; lng: number }; text: string }>;
  // Ground elevation sampled along the bore path (USGS 3DEP, feet): dists[i]
  // feet from the start of the run, elevs[i] feet above sea level.
  terrain?: {
    dists: number[];
    elevs: number[];
    // Rig and drill side picked on the admin workbench (src/lib/bore-on/profile).
    drillId?: string;
    drillSide?: "start" | "end";
  } | null;
  runFeet?: number;
  segmentFeet?: number[];
  service?: string;
  pipeSize?: string; // e.g. '1"', '2"', '4"+', "not-sure"
  address?: string; // geocoded address the customer searched, if any
  version?: 2;
}

export interface JobApplication {
  id: string;
  name: string;
  email: string;
  phone: string;
  positionsInterested: string[];
  hasCDL: boolean | null;
  equipmentExperience: string;
  resumeUrl: string;
  howHeard: string;
  status: "new" | "reviewed" | "contacted" | "hired" | "declined";
  createdAt: string;
  notes: string;
}

export interface SiteSettings {
  companyName: string;
  legalName: string;
  phone: string;
  email: string;
  address: string;
  poBox: string;
  city: string;
  state: string;
  zip: string;
  hours: Record<string, string>;
  socialLinks: Record<string, string>;
}
