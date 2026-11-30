import { describe, it, expect } from 'vitest';
import { groupNodesForExport, buildExportText } from './googleDocs.ts';
import type { Layer, WorldNode } from '../../shared/types.ts';

let counter = 0;
function node(overrides: Partial<WorldNode> = {}): WorldNode {
  counter += 1;
  return {
    id: `node-${counter}`,
    type: 'thought',
    title: `Node ${counter}`,
    body: '',
    layerId: null,
    eraId: null,
    tStart: null,
    tEnd: null,
    tPrecision: null,
    tLabel: null,
    placeId: null,
    lat: null,
    lng: null,
    color: null,
    pinned: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    archivedAt: null,
    tags: [],
    images: [],
    ...overrides,
  };
}

function layer(id: string, name: string): Layer {
  return { id, name, parentId: null, color: null };
}

describe('groupNodesForExport', () => {
  it('orders by timeline ascending, undated last, into a single unheaded section', () => {
    const a = node({ title: 'Later', tStart: 1912 });
    const b = node({ title: 'Earlier', tStart: 1847 });
    const c = node({ title: 'Undated' });
    const sections = groupNodesForExport([a, b, c], 'timeline', []);
    expect(sections).toHaveLength(1);
    expect(sections[0].heading).toBeNull();
    expect(sections[0].nodes.map((n) => n.title)).toEqual(['Earlier', 'Later', 'Undated']);
  });

  it('orders alphabetically into a single unheaded section', () => {
    const a = node({ title: 'Zebra' });
    const b = node({ title: 'Apple' });
    const sections = groupNodesForExport([a, b], 'alphabetical', []);
    expect(sections).toHaveLength(1);
    expect(sections[0].nodes.map((n) => n.title)).toEqual(['Apple', 'Zebra']);
  });

  it('groups by layer using the real layer name, not the raw id', () => {
    const frame = layer('layer-1', 'Outer Story');
    const a = node({ title: 'A', layerId: 'layer-1' });
    const b = node({ title: 'B', layerId: null });
    const sections = groupNodesForExport([a, b], 'layer', [frame]);

    const framed = sections.find((s) => s.heading === 'Outer Story');
    const unlayered = sections.find((s) => s.heading === 'Unlayered');
    expect(framed?.nodes.map((n) => n.title)).toEqual(['A']);
    expect(unlayered?.nodes.map((n) => n.title)).toEqual(['B']);
  });

  it('puts the Unlayered section last regardless of alphabetical layer-name order', () => {
    const zLayer = layer('layer-z', 'Zzz Layer');
    const a = node({ title: 'A', layerId: 'layer-z' });
    const b = node({ title: 'B', layerId: null });
    const sections = groupNodesForExport([a, b], 'layer', [zLayer]);
    expect(sections.map((s) => s.heading)).toEqual(['Zzz Layer', 'Unlayered']);
  });

  it('falls back to "Unknown layer" for a layerId with no matching layer (deleted layer, stale reference)', () => {
    const a = node({ title: 'A', layerId: 'does-not-exist' });
    const sections = groupNodesForExport([a], 'layer', []);
    expect(sections[0].heading).toBe('Unknown layer');
  });
});

describe('buildExportText', () => {
  it('renders a heading-2 range for each node title and includes type + body', () => {
    const a = node({ title: 'Perpetua Lindqvist', type: 'character', body: 'Times every tram.' });
    const { text, headingRanges } = buildExportText([{ heading: null, nodes: [a] }]);

    expect(text).toContain('Perpetua Lindqvist\n');
    expect(text).toContain('Character\n');
    expect(text).toContain('Times every tram.\n');

    const titleRange = headingRanges.find((r) => r.level === 2);
    expect(titleRange).toBeDefined();
    expect(text.slice(titleRange!.start, titleRange!.end)).toBe('Perpetua Lindqvist');
  });

  it('includes the tLabel in the subtitle line when the node is dated', () => {
    const a = node({ title: 'The Long Stall', type: 'event', tLabel: 'spring 1912' });
    const { text } = buildExportText([{ heading: null, nodes: [a] }]);
    expect(text).toContain('Event — spring 1912\n');
  });

  it('omits a body line entirely for an empty-body node rather than a blank line', () => {
    const a = node({ title: 'Bare', body: '' });
    const { text } = buildExportText([{ heading: null, nodes: [a] }]);
    const lines = text.split('\n');
    // title, subtitle, then straight to the blank separator — no stray empty body line
    expect(lines[0]).toBe('Bare');
    expect(lines[1]).toBe('Thought');
    expect(lines[2]).toBe('');
  });

  it('produces a heading-1 range for a section heading, offset exactly at its own line', () => {
    const a = node({ title: 'A' });
    const { text, headingRanges } = buildExportText([{ heading: 'Outer Story', nodes: [a] }]);
    const sectionRange = headingRanges.find((r) => r.level === 1);
    expect(sectionRange).toBeDefined();
    expect(text.slice(sectionRange!.start, sectionRange!.end)).toBe('Outer Story');
  });

  it('every heading range is a real, non-empty substring at its stated offset — no drift between nodes', () => {
    const a = node({ title: 'First', body: 'One paragraph.' });
    const b = node({ title: 'Second', body: 'Another paragraph, longer than the first one by a bit.' });
    const { text, headingRanges } = buildExportText([{ heading: null, nodes: [a, b] }]);
    const titles = headingRanges.filter((r) => r.level === 2).map((r) => text.slice(r.start, r.end));
    expect(titles).toEqual(['First', 'Second']);
  });

  it('produces empty text for no sections', () => {
    expect(buildExportText([]).text).toBe('');
    expect(buildExportText([]).headingRanges).toEqual([]);
  });
});
