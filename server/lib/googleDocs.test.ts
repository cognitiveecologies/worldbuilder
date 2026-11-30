import { describe, it, expect } from 'vitest';
import type { docs_v1 } from 'googleapis';
import { extractDocId, countWords, textOf } from './googleDocs.ts';

describe('extractDocId', () => {
  it('pulls the id out of a full edit URL', () => {
    expect(extractDocId('https://docs.google.com/document/d/1aBcD3fGhIjKlMnOp/edit')).toBe('1aBcD3fGhIjKlMnOp');
  });

  it('pulls the id out of a URL with extra query params and a fragment', () => {
    expect(extractDocId('https://docs.google.com/document/d/1aBcD3fGhIjKlMnOp/edit?usp=sharing#heading=h.abc'))
      .toBe('1aBcD3fGhIjKlMnOp');
  });

  it('accepts a bare document id', () => {
    expect(extractDocId('1aBcD3fGhIjKlMnOp')).toBe('1aBcD3fGhIjKlMnOp');
  });

  it('trims surrounding whitespace', () => {
    expect(extractDocId('  1aBcD3fGhIjKlMnOp  ')).toBe('1aBcD3fGhIjKlMnOp');
  });

  it('rejects something that is neither a doc URL nor a plausible id', () => {
    expect(extractDocId('not a url or id')).toBeNull();
    expect(extractDocId('short')).toBeNull();
    expect(extractDocId('')).toBeNull();
  });

  it('rejects a Google Sheets URL — wrong document type, not a doc id to salvage', () => {
    expect(extractDocId('https://docs.google.com/spreadsheets/d/1aBcD3fGhIjKlMnOp/edit')).toBeNull();
  });
});

describe('countWords', () => {
  it('counts space-separated words', () => {
    expect(countWords('The flood took everyone\'s names first')).toBe(6);
  });

  it('treats runs of whitespace, including newlines, as single separators', () => {
    expect(countWords('one\n\ntwo   three\tfour')).toBe(4);
  });

  it('returns 0 for empty or whitespace-only text', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('   \n\n  ')).toBe(0);
  });

  it('ignores leading/trailing whitespace', () => {
    expect(countWords('  three little words  ')).toBe(3);
  });

  it('counts a single word', () => {
    expect(countWords('Viaduct')).toBe(1);
  });
});

describe('textOf', () => {
  /** A minimal but structurally real Document — same shape google.docs()
   * actually returns (StructuralElement → Paragraph → ParagraphElement →
   * TextRun), not a flattened stand-in. */
  function doc(paragraphs: string[]): docs_v1.Schema$Document {
    return {
      body: {
        content: paragraphs.map((text) => ({
          paragraph: { elements: [{ textRun: { content: text } }] },
        })),
      },
    };
  }

  it('concatenates text runs across multiple paragraphs', () => {
    expect(textOf(doc(['Three days of fog the fruit seller never predicted.\n', 'Cloudstep lost half its umbrellas.\n'])))
      .toBe('Three days of fog the fruit seller never predicted.\nCloudstep lost half its umbrellas.\n');
  });

  it('joins multiple text runs within one paragraph (e.g. mixed bold/plain text)', () => {
    const mixed: docs_v1.Schema$Document = {
      body: {
        content: [
          {
            paragraph: {
              elements: [
                { textRun: { content: 'The ' } },
                { textRun: { content: 'Tram Depot', textStyle: { bold: true } } },
                { textRun: { content: ' kept a ledger.\n' } },
              ],
            },
          },
        ],
      },
    };
    expect(textOf(mixed)).toBe('The Tram Depot kept a ledger.\n');
  });

  it('skips non-paragraph structural elements (e.g. section breaks) rather than throwing', () => {
    const withBreak: docs_v1.Schema$Document = {
      body: {
        content: [
          { paragraph: { elements: [{ textRun: { content: 'Before the break.\n' } }] } },
          { sectionBreak: {} },
          { paragraph: { elements: [{ textRun: { content: 'After the break.\n' } }] } },
        ],
      },
    };
    expect(textOf(withBreak)).toBe('Before the break.\nAfter the break.\n');
  });

  it('skips non-text paragraph elements (e.g. inline images) rather than throwing', () => {
    const withImage: docs_v1.Schema$Document = {
      body: {
        content: [
          {
            paragraph: {
              elements: [
                { textRun: { content: 'A photo: ' } },
                { inlineObjectElement: { inlineObjectId: 'kix.abc123' } },
                { textRun: { content: ' from the archive.\n' } },
              ],
            },
          },
        ],
      },
    };
    expect(textOf(withImage)).toBe('A photo:  from the archive.\n');
  });

  it('returns empty string for a document with no body content', () => {
    expect(textOf({})).toBe('');
    expect(textOf({ body: {} })).toBe('');
    expect(textOf({ body: { content: [] } })).toBe('');
  });

  it('end to end: a realistic short manuscript counts correctly', () => {
    const manuscript = doc([
      'Three days of fog the fruit seller never predicted.\n',
      'Cloudstep lost half its umbrellas.\n',
      'Nobody agreed on what came after.\n',
    ]);
    expect(countWords(textOf(manuscript))).toBe(20);
  });
});
