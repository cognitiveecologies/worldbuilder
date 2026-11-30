// Types shared by the server and the client.
// The client imports these directly — there is no duplicated shape anywhere.

/**
 * The core split the whole app rests on: a Node is a thing that exists once
 * — a thought, an event, a character, a place, a concept, a storyline. A
 * Placement is that node *appearing* on a particular board at a particular
 * position. One node can have many placements — that's what lets a note
 * live on a canvas about the Tram Depot AND a canvas about a character's
 * arc, all pointing at the same row, editable from either.
 *
 * Every view in the app (canvas, map, timeline, graph, table) is a
 * projection of the `node`/`edge` tables filtered by the same NodeFilter —
 * that's why a filter like "everything touching the Tram Depot" behaves
 * identically no matter which view is showing it.
 *
 * 'thought' is deliberately one order below the other five: a raw idea or
 * brainstorm that hasn't been promoted into a character/place/event/concept/
 * strand of its own yet. It carries no special schema of its own — what
 * makes it "belong" to a higher-order node is an ordinary edge, same as any
 * other connection (see ConnectionsPanel) — so a thought linked to a
 * character shows up right on that character's page without a dedicated
 * column or table.
 */
export type NodeType = 'thought' | 'event' | 'character' | 'place' | 'concept' | 'strand';

export const NODE_TYPES: readonly NodeType[] = [
  'thought',
  'event',
  'character',
  'place',
  'concept',
  'strand',
] as const;

export const NODE_TYPE_META: Record<NodeType, { label: string; description: string }> = {
  thought: { label: 'Thought', description: 'A loose idea or brainstorm — usually about something higher-order, like a character, place, or event.' },
  event: { label: 'Event', description: 'Something that happens at a place and time.' },
  character: { label: 'Character', description: 'A person who appears in the work.' },
  place: { label: 'Place', description: 'A location, real or invented, with a page and (optionally) map coordinates.' },
  concept: { label: 'Concept', description: 'An idea, theme, or organization that recurs — has no fixed time or place.' },
  strand: { label: 'Strand', description: 'A narrative thread with an ordered spine of events, laid out as its own lane on the timeline.' },
};

/**
 * How precisely a date is known. Drives rendering on the timeline: 'exact'
 * draws a point, 'decade' or 'century' draws a soft band across the whole
 * span rather than pretending to a precision the note doesn't have.
 */
export type TimePrecision = 'exact' | 'month' | 'year' | 'decade' | 'century' | 'unknown';

export interface WorldNode {
  id: string;
  type: NodeType;
  title: string;
  /** Markdown. */
  body: string;
  layerId: string | null;
  /**
   * Usually null — era membership is *derived* by comparing tStart/tEnd
   * against each era's window (see server/lib/era.ts). Set only to force a
   * node into an era it wouldn't otherwise fall into, e.g. an undated note
   * you already know belongs to "Cable Days."
   */
  eraId: string | null;
  /** Fractional year, e.g. 1893.5. Null for undated nodes. */
  tStart: number | null;
  tEnd: number | null;
  tPrecision: TimePrecision | null;
  /** The author's original phrasing ("late in her life"), preserved for display. */
  tLabel: string | null;
  /** For a non-place node: the place node this is "located at." */
  placeId: string | null;
  /** Only meaningful when type === 'place'. */
  lat: number | null;
  lng: number | null;
  color: string | null;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  tags: string[];
  images: Image[];
}

/**
 * The relationship vocabulary is deliberately open — `rel` is free text, not
 * a closed union or a SQL CHECK constraint, so the work can grow its own
 * vocabulary. REL_SUGGESTIONS seeds the UI's autocomplete; it is not
 * exhaustive.
 */
export const REL_SUGGESTIONS: readonly { rel: string; label: string; directed: boolean }[] = [
  { rel: 'mentions', label: 'mentions', directed: true },
  { rel: 'causes', label: 'causes', directed: true },
  { rel: 'echoes', label: 'echoes', directed: false },
  { rel: 'part_of', label: 'is part of', directed: true },
  { rel: 'appears_in', label: 'appears in', directed: true },
  { rel: 'located_at', label: 'located at', directed: true },
  { rel: 'precedes', label: 'precedes', directed: true },
  { rel: 'contradicts', label: 'contradicts', directed: false },
  { rel: 'variant_of', label: 'is a variant of', directed: true },
] as const;

export type EdgeOrigin = 'human' | 'suggested';

/**
 * Edges connect NODES, not placements — a relationship is true wherever
 * both nodes appear, on whichever board or view you're looking at.
 * origin/confirmed exist so AI-suggested links (Phase 5) render as ghost
 * connections until accepted — nothing is silently written into the world.
 */
export interface Edge {
  id: string;
  fromNode: string;
  toNode: string;
  rel: string;
  weight: number;
  note: string | null;
  origin: EdgeOrigin;
  confirmed: boolean;
  createdAt: string;
}

export interface Board {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface Placement {
  id: string;
  boardId: string;
  nodeId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  createdAt: string;
}

/** A placement with its node hydrated — what a canvas actually renders. */
export interface PlacedNode extends Placement {
  node: WorldNode;
}

/** The full payload for rendering one board. */
export interface BoardDetail {
  board: Board;
  placements: PlacedNode[];
  /** Every edge whose endpoints are both placed on this board. */
  edges: Edge[];
}

/**
 * Nested storytelling depth (a story told inside a story inside a story).
 * parentId lets the UI collapse everything below a given level.
 */
export interface Layer {
  id: string;
  name: string;
  parentId: string | null;
  color: string | null;
}

/**
 * A named window on the ONE main timeline — not a branching alternate.
 * Membership is derived from a node's date range overlapping [tStart, tEnd];
 * see server/lib/era.ts.
 */
export interface Era {
  id: string;
  name: string;
  tStart: number;
  tEnd: number;
  color: string | null;
}

export interface Tag {
  id: string;
  name: string;
  color: string | null;
}

export type ImageSource = 'pinterest' | 'upload' | 'ai';

export interface Image {
  id: string;
  /** Relative path under data/images/. */
  path: string;
  /** Content hash — how Pinterest re-sync avoids re-downloading or duplicating. */
  hash: string;
  source: ImageSource;
  sourceUrl: string | null;
  pinterestPinId: string | null;
  boardName: string | null;
  w: number | null;
  h: number | null;
  createdAt: string;
}

/** One sample in a manuscript doc's word-count history. */
export interface WordCountSample {
  id: string;
  docId: string;
  docTitle: string | null;
  countedAt: string;
  words: number;
}

/**
 * Whether the app currently holds a Pinterest OAuth token — never the token
 * itself, which stays server-side in `settings` (see server/lib/pinterest.ts).
 */
export interface PinterestStatus {
  connected: boolean;
  username: string | null;
  /** False when PINTEREST_CLIENT_ID/SECRET aren't set in .env — connecting
   * isn't possible yet, distinct from "configured but not connected". */
  configured: boolean;
}

export interface PinterestBoard {
  id: string;
  name: string;
  pinCount: number;
  imageUrl: string | null;
}

/** Returned after a sync pass over one board — how much of it was new. */
export interface PinterestSyncResult {
  boardName: string;
  pinCount: number;
  added: number;
  skipped: number;
}

/**
 * Whether the app currently holds a Google OAuth token — never the token
 * itself, which stays server-side in `settings` (see server/lib/google.ts).
 */
export interface GoogleStatus {
  connected: boolean;
  email: string | null;
  /** False when GOOGLE_CLIENT_ID/SECRET aren't set in .env. */
  configured: boolean;
}

/** A manuscript Google Doc the progress line is tracking. */
export interface TrackedDoc {
  id: string;
  title: string;
  addedAt: string;
}

/** A tracked doc joined with its most recent word count, if it's been
 * sampled at least once (a doc added but never successfully refreshed
 * has none yet). */
export interface TrackedDocWithCount extends TrackedDoc {
  words: number | null;
  countedAt: string | null;
}

export type ExportOrderBy = 'timeline' | 'layer' | 'alphabetical';

/** Returned after compiling notes into a new Google Doc. */
export interface ExportDocResult {
  documentId: string;
  url: string;
  nodeCount: number;
}

/**
 * A node ranked by semantic similarity to a query — cosine score in [-1, 1],
 * though in practice bge-small's normalized vectors put related text well
 * above 0. Surfaces notes that never use the query's actual words.
 */
export interface SemanticSearchHit {
  node: WorldNode;
  score: number;
}

/**
 * A synthesized answer to a free-text question over the whole world, with
 * every claim traceable back to the nodes it drew from. `citedNodes` is
 * only ever nodes that were both cited by the model AND genuinely part of
 * the retrieved context — never a hallucinated id, since citations are
 * resolved server-side from an index into the candidate list, not an id
 * the model has to get exactly right.
 */
export interface AskResult {
  answer: string;
  citedNodes: WorldNode[];
  /** Every node retrieved as context, whether or not the model ended up citing it. */
  consideredNodes: WorldNode[];
}

/** Returned after a suggest-edges pass — how many new ghost connections it proposed. */
export interface SuggestEdgesResult {
  suggested: number;
  consideredPairs: number;
}

/* ------------------------------------------------------------------ *
 * Request payloads
 * ------------------------------------------------------------------ */

export interface CreateNodeInput {
  type: NodeType;
  title: string;
  body?: string;
  layerId?: string | null;
  eraId?: string | null;
  tStart?: number | null;
  tEnd?: number | null;
  tPrecision?: TimePrecision | null;
  tLabel?: string | null;
  placeId?: string | null;
  lat?: number | null;
  lng?: number | null;
  color?: string | null;
  pinned?: boolean;
  tags?: string[];
  /** If provided, immediately places the new node on this board. */
  placement?: { boardId: string; x: number; y: number; w?: number; h?: number };
}

export interface UpdateNodeInput {
  title?: string;
  body?: string;
  layerId?: string | null;
  eraId?: string | null;
  tStart?: number | null;
  tEnd?: number | null;
  tPrecision?: TimePrecision | null;
  tLabel?: string | null;
  placeId?: string | null;
  lat?: number | null;
  lng?: number | null;
  color?: string | null;
  pinned?: boolean;
  tags?: string[];
  archived?: boolean;
}

/**
 * The one filter shape every view (canvas, map, timeline, graph, table)
 * builds its query from — this is what makes "everything touching the
 * Tram Depot" behave identically everywhere.
 */
export interface NodeFilter {
  type?: NodeType;
  tag?: string;
  layerId?: string;
  eraId?: string;
  /** Fractional-year range; matches any node whose [tStart, tEnd] overlaps. */
  tFrom?: number;
  tTo?: number;
  /** Nodes connected by any edge to this node id. */
  linkedTo?: string;
  /** Full-text search over title + body. */
  q?: string;
  includeArchived?: boolean;
  limit?: number;
}

export interface CreateEdgeInput {
  fromNode: string;
  toNode: string;
  rel: string;
  weight?: number;
  note?: string | null;
  origin?: EdgeOrigin;
  confirmed?: boolean;
}

export interface UpdateEdgeInput {
  rel?: string;
  weight?: number;
  note?: string | null;
  confirmed?: boolean;
}

export interface CreateBoardInput {
  name: string;
}

export interface CreatePlacementInput {
  boardId: string;
  nodeId: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  z?: number;
}

export interface UpdatePlacementInput {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  z?: number;
}

export interface CreateLayerInput {
  name: string;
  parentId?: string | null;
  color?: string | null;
}

export interface UpdateLayerInput {
  name?: string;
  parentId?: string | null;
  color?: string | null;
}

export interface CreateEraInput {
  name: string;
  tStart: number;
  tEnd: number;
  color?: string | null;
}

export interface UpdateEraInput {
  name?: string;
  tStart?: number;
  tEnd?: number;
  color?: string | null;
}

export interface UpdateBoardInput {
  name?: string;
}

export interface CreateTagInput {
  name: string;
  color?: string | null;
}

export interface UpdateTagInput {
  name?: string;
  color?: string | null;
}

export interface CreateImageInput {
  path: string;
  hash: string;
  source: ImageSource;
  sourceUrl?: string | null;
  pinterestPinId?: string | null;
  boardName?: string | null;
  w?: number | null;
  h?: number | null;
}

/** Every board a node appears on — the "where else does this show up" query. */
export interface NodeAppearances {
  node: WorldNode;
  boards: Board[];
}

/** Every edge touching a node, with the other endpoint hydrated — powers the backlinks panel. */
export interface NodeBacklink {
  edge: Edge;
  other: WorldNode;
  /** Whether `other` is the source (this node is the target) or vice versa. */
  direction: 'incoming' | 'outgoing';
}

/** A node the bulk-import classifier thinks a candidate relates to, or might duplicate. */
export interface BulkImportNodeRef {
  nodeId: string;
  title: string;
  type: NodeType;
}

/**
 * One item the bulk-import classifier pulled out of a pasted block of text
 * — not yet saved as a node. The client reviews/edits these and creates them
 * through the ordinary POST /api/nodes (and POST /api/edges for a thought's
 * parent link), same as any other node — this shape never touches the
 * database on its own.
 */
export interface BulkImportCandidate {
  type: NodeType;
  title: string;
  body: string;
  /** Existing higher-order nodes this thought plausibly pertains to — only ever populated when type === 'thought'. */
  suggestedParents: BulkImportNodeRef[];
  /** An existing node this candidate might already duplicate, above a similarity floor. */
  possibleDuplicate: (BulkImportNodeRef & { score: number }) | null;
}

export interface BulkImportResult {
  candidates: BulkImportCandidate[];
}
