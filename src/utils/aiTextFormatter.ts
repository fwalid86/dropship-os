export type AiInlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'code'; value: string };

export type AiTextBlock =
  | { type: 'heading'; level: 1 | 2 | 3; tokens: AiInlineToken[] }
  | { type: 'bullet_list'; items: AiInlineToken[][] }
  | { type: 'ordered_list'; items: Array<{ num: string; tokens: AiInlineToken[] }> }
  | { type: 'paragraph'; lines: AiInlineToken[][] };

export function parseAiInlineTokens(
  line: string,
  options?: { supportSingleStarBold?: boolean }
): AiInlineToken[] {
  const supportSingleStar = options?.supportSingleStarBold ?? true;
  if (!line) return [{ type: 'text', value: '' }];

  const tokens: AiInlineToken[] = [];
  // Match `code`, **double-bold**, or WhatsApp *single-bold* (without matching stray spaced asterisks like "2 * 3")
  const regex = supportSingleStar
    ? /(`[^`\n]+`|\*\*[^*\n]+?\*\*|\*(?!\s)[^*\n]+?(?<!\s)\*)/g
    : /(`[^`\n]+`|\*\*[^*\n]+?\*\*)/g;

  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ type: 'text', value: line.slice(lastIdx, match.index) });
    }
    const seg = match[0];
    if (seg.startsWith('`') && seg.endsWith('`') && seg.length >= 2) {
      tokens.push({ type: 'code', value: seg.slice(1, -1) });
    } else if (seg.startsWith('**') && seg.endsWith('**') && seg.length >= 4) {
      tokens.push({ type: 'bold', value: seg.slice(2, -2) });
    } else if (seg.startsWith('*') && seg.endsWith('*') && seg.length >= 2) {
      tokens.push({ type: 'bold', value: seg.slice(1, -1) });
    } else {
      tokens.push({ type: 'text', value: seg });
    }
    lastIdx = match.index + seg.length;
  }

  if (lastIdx < line.length) {
    tokens.push({ type: 'text', value: line.slice(lastIdx) });
  }

  return tokens.length > 0 ? tokens : [{ type: 'text', value: line }];
}

export function parseAiFormattedBlocks(
  rawText: string,
  mode: 'markdown' | 'chat' = 'markdown'
): AiTextBlock[] {
  const clean = (rawText || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const supportSingleStarBold = true;
  const lines = clean.split('\n');
  const blocks: AiTextBlock[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Markdown headings in markdown mode
    if (mode === 'markdown') {
      const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
      if (headingMatch) {
        const level = Math.min(3, headingMatch[1].length) as 1 | 2 | 3;
        blocks.push({
          type: 'heading',
          level,
          tokens: parseAiInlineTokens(headingMatch[2].trim(), { supportSingleStarBold }),
        });
        i += 1;
        continue;
      }
    }

    // Bullet lists (- ..., • ..., * ...)
    if (/^(?:[-•]|\*\s+)\s*.+$/.test(trimmed)) {
      const items: AiInlineToken[][] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const m = cur.match(/^(?:[-•]|\*)\s+(.+)$/);
        if (!m) break;
        items.push(parseAiInlineTokens(m[1].trim(), { supportSingleStarBold }));
        i += 1;
      }
      if (items.length > 0) {
        blocks.push({ type: 'bullet_list', items });
        continue;
      }
    }

    // Numbered lists (1. ..., 2) ...)
    if (/^\d{1,2}[.)]\s+.+$/.test(trimmed)) {
      const items: Array<{ num: string; tokens: AiInlineToken[] }> = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const m = cur.match(/^(\d{1,2})[.)]\s+(.+)$/);
        if (!m) break;
        items.push({
          num: m[1],
          tokens: parseAiInlineTokens(m[2].trim(), { supportSingleStarBold }),
        });
        i += 1;
      }
      if (items.length > 0) {
        blocks.push({ type: 'ordered_list', items });
        continue;
      }
    }

    // Paragraph lines up to blank line, heading, or list item
    const paraLines: AiInlineToken[][] = [];
    while (i < lines.length) {
      const curRaw = lines[i].trimEnd();
      const cur = curRaw.trim();
      if (!cur) break;
      if (mode === 'markdown' && /^#{1,3}\s+/.test(cur)) break;
      if (/^(?:[-•]|\*\s+)\s+.+$/.test(cur)) break;
      if (/^\d{1,2}[.)]\s+.+$/.test(cur)) break;
      paraLines.push(parseAiInlineTokens(cur, { supportSingleStarBold }));
      i += 1;
    }

    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', lines: paraLines });
    }
  }

  return blocks;
}

/**
 * Ensures AI replies intended for WhatsApp / Inbox Chat use WhatsApp-compatible
 * single-asterisk bold (*teks*) rather than markdown **double** or ### headings.
 */
export function normalizeWhatsAppChatFormat(text: string): string {
  return (text || '')
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,3}\s+(.+)$/gm, (_m, title: string) => `*${title.trim()}*`)
    .replace(/\*\*([^*\n]+?)\*\*/g, '*$1*')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
