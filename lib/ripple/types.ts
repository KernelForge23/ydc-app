/**
 * Ripple's shared data format: the contract between the engine and the screens.
 * Agree any change here with your teammate before making it.
 */

/** What the user submits. Never add personal details. */
export interface RippleRequest {
  event: string;
  businessType: string;
  city: string;
  /** Up to 5 things the business buys. */
  purchases: string[];
}

export interface RippleNode {
  id: string;
  /** "impact" means it affects this user directly. */
  kind: "event" | "effect" | "impact";
  label: string;
  /** The event is level 0; the deepest effect is level 3. */
  level: 0 | 1 | 2 | 3;
  direction: "up" | "down" | "unclear";
}

export interface Source {
  id: string;
  url: string;
  title: string;
  publisher: string;
  /** YYYY-MM-DD, or null when the page gives no date. Never guess. */
  publishedAt: string | null;
  tier: "official" | "news" | "trade" | "other";
  /** Copies of the same story share one originId and count as one source. */
  originId: string;
}

/** Only quotes that code has found in the source text may become Evidence. */
export interface Evidence {
  sourceId: string;
  quote: string;
  stance: "supports" | "contradicts";
  /** "states" = the quote says A causes B; "implies" = the reader must infer it. */
  directness: "states" | "implies";
}

export type LinkStatus =
  | "checking"
  | "supported"
  | "limited"
  | "disputed"
  | "unproven";

export interface ScoreParts {
  /** 35 official, 25 news, 15 trade, 5 other. Best supporting source wins. */
  source: number;
  /** 25 within 30 days, 15 within 90, 5 within 365, otherwise 0. */
  recency: number;
  /** 10 for one independent source, 18 for two, 25 for three or more. */
  independence: number;
  /** 15 if any supporting quote states the link, otherwise 5. */
  directness: number;
}

export interface RippleLink {
  id: string;
  from: string;
  to: string;
  /** One cautious sentence: "may", never "will". */
  claim: string;
  status: LinkStatus;
  /** Null while checking and when unproven. */
  score: number | null;
  scoreParts: ScoreParts | null;
  evidence: Evidence[];
}

export interface Action {
  id: string;
  text: string;
  /** Links this action relies on. Never an unproven one. */
  linkIds: string[];
}

export interface CompanyCard {
  id: string;
  name: string;
  exposure: string;
  sourceIds: string[];
}

/** Something the user should know went missing, such as a failed API. */
export interface Notice {
  id: string;
  message: string;
}

export interface RippleRun {
  id: string;
  /** "saved" runs must be labelled as saved on screen. */
  mode: "live" | "saved";
  /** ISO time. Recency is always scored against this. */
  startedAt: string;
  request: RippleRequest;
  summary: string;
  /** The reports the summary is based on, for the "Reports" list on screen. */
  summarySourceIds: string[];
  nodes: RippleNode[];
  links: RippleLink[];
  sources: Source[];
  actions: Action[];
  companies: CompanyCard[];
  notices: Notice[];
}

/**
 * What POST /api/ripple streams: one JSON object per line.
 * Items are upserts, so a repeated id replaces the earlier item.
 * Send a source before any link that cites it, and nodes before their links.
 */
export type RippleStreamEvent =
  | { type: "start"; id: string; startedAt: string; request: RippleRequest }
  | { type: "summary"; text: string; sourceIds: string[] }
  | { type: "node"; node: RippleNode }
  | { type: "source"; source: Source }
  | { type: "link"; link: RippleLink }
  | { type: "action"; action: Action }
  | { type: "company"; company: CompanyCard }
  | { type: "notice"; notice: Notice }
  | { type: "done" }
  | { type: "error"; message: string };

/** Body of every non-200 JSON reply from our own routes. */
export interface ApiError {
  error: "invalid_request" | "access_code" | "not_configured" | "failed";
  message: string;
}

/** POST /api/ask: one question about one link. */
export interface AskRequest {
  question: string;
  /** The link's claim, copied from the map. */
  claim: string;
  event: string;
  city: string;
}

export interface AskSource {
  url: string;
  title: string;
  excerpt: string | null;
}

export interface AskAnswer {
  text: string;
  /** Empty means the screen must mark the answer as unsourced. */
  sources: AskSource[];
}
