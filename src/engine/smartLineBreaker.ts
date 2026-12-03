import type { ConvertedDocBlock, ConvertedDocContent } from '../types';

/**
 * Formats converted prose so it respects explicit PDF newlines and breaks dense
 * multi-sentence blocks cleanly onto notebook lines without awkward crowding.
 */
export function formatSmartLineBreaks(raw: string, breakLongSentences = true): string {
  if (!raw) return '';
  const normalized = raw
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!breakLongSentences) return normalized;

  const lines = normalized.split('\n');
  const out: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }

    // Split only long multi-sentence paragraphs at clean sentence boundaries
    // while keeping abbreviations/decimal numbers intact
    if (trimmed.length > 88) {
      const sentenceParts = trimmed
        .split(/(?<=[.!?])\s+(?=[\u0590-\u05FFA-Za-z0-9(•\-])/g)
        .map((s) => s.trim())
        .filter(Boolean);

      if (sentenceParts.length > 1) {
        let buffer = '';
        for (const sent of sentenceParts) {
          if (!buffer) {
            buffer = sent;
          } else if (buffer.length + sent.length <= 72) {
            buffer = `${buffer} ${sent}`;
          } else {
            out.push(buffer);
            buffer = sent;
          }
        }
        if (buffer) out.push(buffer);
        continue;
      }
    }

    out.push(trimmed);
  }

  return out.join('\n');
}

/**
 * Extracts concise backward-compatible fields from structured blocks so
 * companion AI, search, flashcards, and older UI helpers work seamlessly.
 */
export function summarizeBlocksToLegacyFields(
  blocks: ConvertedDocBlock[],
  fallbackTitle = 'סיכום מסמך',
): Pick<
  ConvertedDocContent,
  'title' | 'introParagraph' | 'equation' | 'detailParagraph' | 'diagramCaption'
> {
  let title = fallbackTitle;
  const paragraphs: string[] = [];
  let equation = '';
  let diagramCaption = '';

  for (const b of blocks) {
    if (b.type === 'heading' && b.text?.trim() && title === fallbackTitle) {
      title = b.text.trim();
    } else if (b.type === 'paragraph' && b.text?.trim()) {
      paragraphs.push(b.text.trim());
    } else if (b.type === 'callout' && b.text?.trim()) {
      paragraphs.push(`${b.calloutTitle ? `${b.calloutTitle}: ` : ''}${b.text.trim()}`);
    } else if ((b.type === 'bullets' || b.type === 'numbered') && b.items?.length) {
      paragraphs.push(b.items.slice(0, 4).join(' • '));
    } else if (b.type === 'formula' && b.formula?.trim() && !equation) {
      equation = b.formula.trim();
    } else if (b.type === 'diagram' && b.diagram) {
      diagramCaption = b.diagram.caption || b.diagram.title || diagramCaption;
    }
  }

  return {
    title,
    introParagraph: paragraphs[0] || '',
    equation,
    detailParagraph: paragraphs.slice(1).join('\n'),
    diagramCaption,
  };
}

/**
 * Converts legacy ConvertedDocContent (without blocks) into a clean block list
 * so every screen renders through a unified line-locked pipeline.
 */
export function ensureDocumentBlocks(doc: ConvertedDocContent): ConvertedDocBlock[] {
  if (Array.isArray(doc.blocks) && doc.blocks.length > 0) {
    return doc.blocks;
  }
  const blocks: ConvertedDocBlock[] = [];
  if (doc.title?.trim()) {
    blocks.push({ id: 'blk-title', type: 'heading', text: doc.title.trim() });
  }
  if (doc.introParagraph?.trim()) {
    blocks.push({ id: 'blk-intro', type: 'paragraph', text: doc.introParagraph.trim() });
  }
  if (doc.equation?.trim()) {
    blocks.push({ id: 'blk-eq', type: 'formula', formula: doc.equation.trim() });
  }
  if (doc.detailParagraph?.trim()) {
    blocks.push({ id: 'blk-detail', type: 'paragraph', text: doc.detailParagraph.trim() });
  }
  return blocks;
}
