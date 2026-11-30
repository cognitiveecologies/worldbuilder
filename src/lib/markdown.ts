/**
 * A deliberately small markdown-to-HTML renderer for the live preview pane —
 * headers, bold, italic, links, and lists. Not CommonMark-complete; the
 * upgrade path (noted in the project plan) is CodeMirror with real markdown
 * support if that ever matters more than "good enough while brainstorming."
 *
 * Escapes HTML from the raw input FIRST, then applies formatting — every
 * substitution below operates on already-escaped text, so nothing a user
 * types can inject markup into the preview.
 */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderInline(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>');
}

export function renderMarkdownPreview(raw: string): string {
  const lines = escapeHtml(raw).split('\n');
  const html: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) { html.push('</ul>'); inList = false; }
  };

  for (const line of lines) {
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      closeList();
      const level = heading[1].length;
      html.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      continue;
    }

    const item = /^[-*]\s+(.*)$/.exec(line);
    if (item) {
      if (!inList) { html.push('<ul>'); inList = true; }
      html.push(`<li>${renderInline(item[1])}</li>`);
      continue;
    }

    closeList();
    if (line.trim() === '') {
      html.push('');
    } else {
      html.push(`<p>${renderInline(line)}</p>`);
    }
  }
  closeList();

  return html.join('\n');
}
