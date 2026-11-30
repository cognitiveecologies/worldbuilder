import { google, type Auth, type docs_v1 } from 'googleapis';
import { getSetting, setSetting } from '../db.ts';
import type { ExportDocResult, ExportOrderBy, Layer, TrackedDoc, WorldNode } from '../../shared/types.ts';

/**
 * Reading a manuscript doc's word count, and (in a later task) writing the
 * compiled export doc — both via the Docs API. The Docs API has no count
 * endpoint, so counting happens locally: walk the document's structural
 * elements down to each TextRun and split on whitespace.
 */

/** Accepts a full Google Docs URL or a bare document ID. Google Docs URLs
 * look like docs.google.com/document/d/<ID>/edit — the ID is always the
 * path segment right after `/d/`. */
export function extractDocId(urlOrId: string): string | null {
  const trimmed = urlOrId.trim();
  const match = /\/document\/d\/([a-zA-Z0-9_-]+)/.exec(trimmed);
  if (match) return match[1];
  // A bare ID has no slashes or spaces and is reasonably long — good enough
  // to distinguish "pasted an ID" from "pasted something that isn't one"
  // without being stricter than Google's own ID format guarantees.
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) return trimmed;
  return null;
}

/** Exported for testing against a realistic mock document shape without a
 * network call — the actual structural walk this whole feature depends on. */
export function textOf(doc: docs_v1.Schema$Document): string {
  // Only the main body — not headers/footers/footnotes, matching what a
  // writer means by "the manuscript's word count". Reads Document.body
  // directly (the default, un-tabbed shape); a doc using Google Docs'
  // newer multi-tab feature would need Document.tabs instead, which this
  // doesn't handle — an edge case a single manuscript file is unlikely to
  // hit.
  const elements = doc.body?.content ?? [];
  let text = '';
  for (const el of elements) {
    for (const pe of el.paragraph?.elements ?? []) {
      text += pe.textRun?.content ?? '';
    }
  }
  return text;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export interface DocWordCount {
  title: string;
  words: number;
}

export async function getDocWordCount(auth: Auth.OAuth2Client, docId: string): Promise<DocWordCount> {
  const docs = google.docs({ version: 'v1', auth });
  const { data } = await docs.documents.get({ documentId: docId });
  return { title: data.title ?? 'Untitled document', words: countWords(textOf(data)) };
}

/* ------------------------------------------------------------------ *
 * Tracked manuscript docs + the word-count goal — small, list-shaped
 * settings, stored as JSON in `settings` rather than a dedicated table
 * (same call as Pinterest's tokens: this is a handful of items a person
 * manages by hand, not something that needs its own migration).
 * Untracking a doc only removes it from this list; its wc_sample history
 * (server/store.ts) is untouched.
 * ------------------------------------------------------------------ */

const SETTING_TRACKED_DOCS = 'google_tracked_docs';
const SETTING_WORD_GOAL = 'word_count_goal';

export function listTrackedDocs(): TrackedDoc[] {
  const raw = getSetting(SETTING_TRACKED_DOCS);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as TrackedDoc[];
  } catch {
    return [];
  }
}

function saveTrackedDocs(docs: TrackedDoc[]): void {
  setSetting(SETTING_TRACKED_DOCS, JSON.stringify(docs));
}

export function addTrackedDoc(doc: TrackedDoc): void {
  saveTrackedDocs([...listTrackedDocs().filter((d) => d.id !== doc.id), doc]);
}

/** Refreshing a doc may reveal it's been renamed since it was tracked —
 * keep the list's title in sync so "add" isn't the only place it updates. */
export function renameTrackedDoc(id: string, title: string): void {
  saveTrackedDocs(listTrackedDocs().map((d) => (d.id === id ? { ...d, title } : d)));
}

export function removeTrackedDoc(id: string): void {
  saveTrackedDocs(listTrackedDocs().filter((d) => d.id !== id));
}

export function getWordCountGoal(): number | null {
  const raw = getSetting(SETTING_WORD_GOAL);
  return raw ? Number(raw) : null;
}

export function setWordCountGoal(words: number): void {
  setSetting(SETTING_WORD_GOAL, String(words));
}

/* ------------------------------------------------------------------ *
 * Export — compiling notes into a new Google Doc, ordered by timeline,
 * layer, or title. Building the full text (and the exact character ranges
 * that need heading styling) happens in one pure pass over already-fetched
 * WorldNodes, kept separate from the two live Docs API calls that actually
 * write it, so the compilation logic is testable without a network call —
 * same split as textOf()/getDocWordCount() above.
 * ------------------------------------------------------------------ */

interface ExportSection {
  /** null when the ordering doesn't group into sections (timeline, alphabetical). */
  heading: string | null;
  nodes: WorldNode[];
}

const TYPE_LABEL: Record<WorldNode['type'], string> = {
  thought: 'Thought',
  event: 'Event',
  character: 'Character',
  place: 'Place',
  concept: 'Concept',
  strand: 'Strand',
};

function nodeSubtitle(node: WorldNode): string {
  const parts = [TYPE_LABEL[node.type]];
  if (node.tLabel) parts.push(node.tLabel);
  return parts.join(' — ');
}

export function groupNodesForExport(nodes: WorldNode[], orderBy: ExportOrderBy, layers: Layer[]): ExportSection[] {
  if (orderBy === 'timeline') {
    const sorted = [...nodes].sort((a, b) => {
      if (a.tStart === null && b.tStart === null) return a.title.localeCompare(b.title);
      if (a.tStart === null) return 1; // undated sorts after everything dated
      if (b.tStart === null) return -1;
      return a.tStart - b.tStart;
    });
    return [{ heading: null, nodes: sorted }];
  }

  if (orderBy === 'alphabetical') {
    return [{ heading: null, nodes: [...nodes].sort((a, b) => a.title.localeCompare(b.title)) }];
  }

  // orderBy === 'layer' — group by layer name (real names, not raw ids),
  // each group alphabetical inside itself; unlayered nodes form their own
  // trailing section rather than being silently dropped.
  const layersById = new Map(layers.map((l) => [l.id, l]));
  const byLayer = new Map<string, WorldNode[]>();
  for (const node of nodes) {
    const key = node.layerId ?? '__unlayered__';
    const list = byLayer.get(key);
    if (list) list.push(node);
    else byLayer.set(key, [node]);
  }

  const sections = [...byLayer.entries()].map(([key, groupNodes]) => ({
    heading: key === '__unlayered__' ? 'Unlayered' : (layersById.get(key)?.name ?? 'Unknown layer'),
    nodes: [...groupNodes].sort((a, b) => a.title.localeCompare(b.title)),
  }));
  sections.sort((a, b) => (a.heading === 'Unlayered' ? 1 : b.heading === 'Unlayered' ? -1 : a.heading!.localeCompare(b.heading!)));
  return sections;
}

interface HeadingRange {
  start: number;
  end: number;
  level: 1 | 2;
}

/** Builds the whole compiled text in one string, plus the exact [start,end)
 * offsets that need heading styling — computed in the same pass so the
 * caller never has to re-scan the text to figure out where a title landed. */
export function buildExportText(sections: ExportSection[]): { text: string; headingRanges: HeadingRange[] } {
  let text = '';
  const headingRanges: HeadingRange[] = [];

  for (const section of sections) {
    if (section.heading) {
      const start = text.length;
      text += `${section.heading}\n`;
      headingRanges.push({ start, end: text.length - 1, level: 1 });
    }
    for (const node of section.nodes) {
      const titleStart = text.length;
      text += `${node.title}\n`;
      headingRanges.push({ start: titleStart, end: text.length - 1, level: 2 });
      text += `${nodeSubtitle(node)}\n`;
      if (node.body.trim()) text += `${node.body.trim()}\n`;
      text += '\n';
    }
  }

  return { text, headingRanges };
}

export async function createExportDoc(
  auth: Auth.OAuth2Client,
  title: string,
  nodes: WorldNode[],
  orderBy: ExportOrderBy,
  layers: Layer[],
): Promise<ExportDocResult> {
  const docs = google.docs({ version: 'v1', auth });
  const { data } = await docs.documents.create({ requestBody: { title } });
  const documentId = data.documentId;
  if (!documentId) throw new Error('Google did not return a document id for the new export doc.');

  const sections = groupNodesForExport(nodes, orderBy, layers);
  const { text, headingRanges } = buildExportText(sections);

  // Index 1 — index 0 is reserved, and a freshly created doc's body already
  // holds the mandatory final newline at index 0..1.
  const baseIndex = 1;
  const requests: docs_v1.Schema$Request[] = [
    { insertText: { location: { index: baseIndex }, text } },
    ...headingRanges.map(({ start, end, level }) => ({
      updateParagraphStyle: {
        range: { startIndex: baseIndex + start, endIndex: baseIndex + end },
        paragraphStyle: { namedStyleType: level === 1 ? 'HEADING_1' : 'HEADING_2' },
        fields: 'namedStyleType',
      },
    })),
  ];

  await docs.documents.batchUpdate({ documentId, requestBody: { requests } });

  return { documentId, url: `https://docs.google.com/document/d/${documentId}/edit`, nodeCount: nodes.length };
}
