import { describe, it, expect } from 'vitest';
import { renderMarkdownPreview } from './markdown.ts';

describe('renderMarkdownPreview', () => {
  it('escapes raw HTML instead of rendering it', () => {
    const html = renderMarkdownPreview('<script>alert(1)</script>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('renders headers, bold, and italic', () => {
    expect(renderMarkdownPreview('# Title')).toBe('<h1>Title</h1>');
    expect(renderMarkdownPreview('a **bold** word')).toContain('<strong>bold</strong>');
    expect(renderMarkdownPreview('a *italic* word')).toContain('<em>italic</em>');
  });

  it('renders a link with target=_blank and rel=noopener, escaping a malicious href', () => {
    const html = renderMarkdownPreview('[click](javascript:alert(1))');
    // javascript: URLs don't match the http(s)-only pattern, so this falls
    // through to plain escaped text rather than becoming a clickable link.
    expect(html).not.toContain('<a ');
    const safe = renderMarkdownPreview('[here](https://example.com)');
    expect(safe).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">here</a>');
  });

  it('groups consecutive list items into one <ul>', () => {
    const html = renderMarkdownPreview('- one\n- two\n- three');
    expect(html).toBe('<ul>\n<li>one</li>\n<li>two</li>\n<li>three</li>\n</ul>');
  });

  it('closes a list when a non-list line follows', () => {
    const html = renderMarkdownPreview('- one\nback to prose');
    expect(html).toBe('<ul>\n<li>one</li>\n</ul>\n<p>back to prose</p>');
  });
});
