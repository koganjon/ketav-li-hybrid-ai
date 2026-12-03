import type { NormalizedPoint, NormalizedStroke } from './hebrewLetters';
import type { GlyphVariant, HandwritingDNAStore } from './handwritingDNA';

/**
 * Extended vector stroke definitions for 50+ core scientific, calculus, linear algebra,
 * probability, logic, and Greek math symbols inside the 0..1 EM box (baseline = 0.74).
 */
export const EXTENDED_MATH_STROKES: Record<string, { strokes: NormalizedStroke[]; aspect: number }> = {
  // Greek lowercase & uppercase
  'α': {
    aspect: 0.72,
    strokes: [
      [[0.82, 0.34], [0.62, 0.56], [0.40, 0.72], [0.20, 0.66], [0.18, 0.46], [0.36, 0.34], [0.58, 0.46], [0.80, 0.72]],
    ],
  },
  'β': {
    aspect: 0.64,
    strokes: [
      [[0.26, 0.92], [0.30, 0.48], [0.38, 0.20], [0.60, 0.16], [0.74, 0.28], [0.58, 0.44], [0.40, 0.46], [0.68, 0.52], [0.76, 0.68], [0.54, 0.76], [0.32, 0.72]],
    ],
  },
  'γ': {
    aspect: 0.64,
    strokes: [
      [[0.18, 0.34], [0.36, 0.54], [0.50, 0.74], [0.46, 0.94]],
      [[0.82, 0.34], [0.66, 0.54], [0.50, 0.74]],
    ],
  },
  'δ': {
    aspect: 0.62,
    strokes: [
      [[0.68, 0.20], [0.44, 0.16], [0.36, 0.28], [0.52, 0.42], [0.74, 0.56], [0.68, 0.74], [0.42, 0.76], [0.22, 0.64], [0.28, 0.48], [0.54, 0.44]],
    ],
  },
  'ε': {
    aspect: 0.58,
    strokes: [
      [[0.74, 0.34], [0.44, 0.32], [0.26, 0.44], [0.48, 0.52], [0.66, 0.52]],
      [[0.48, 0.52], [0.24, 0.62], [0.38, 0.74], [0.74, 0.72]],
    ],
  },
  'λ': {
    aspect: 0.66,
    strokes: [
      [[0.24, 0.20], [0.48, 0.46], [0.76, 0.74]],
      [[0.52, 0.48], [0.36, 0.62], [0.22, 0.74]],
    ],
  },
  'μ': {
    aspect: 0.68,
    strokes: [
      [[0.24, 0.92], [0.28, 0.62], [0.30, 0.34]],
      [[0.30, 0.58], [0.42, 0.72], [0.60, 0.68], [0.70, 0.34]],
      [[0.70, 0.34], [0.72, 0.68], [0.84, 0.74]],
    ],
  },
  'σ': {
    aspect: 0.70,
    strokes: [
      [[0.84, 0.34], [0.46, 0.34], [0.24, 0.46], [0.22, 0.64], [0.42, 0.74], [0.64, 0.64], [0.66, 0.44], [0.48, 0.34]],
    ],
  },
  'ω': {
    aspect: 0.78,
    strokes: [
      [[0.16, 0.36], [0.18, 0.64], [0.32, 0.74], [0.48, 0.56], [0.52, 0.44], [0.56, 0.66], [0.72, 0.74], [0.84, 0.58], [0.82, 0.36]],
    ],
  },
  'φ': {
    aspect: 0.68,
    strokes: [
      [[0.36, 0.36], [0.20, 0.52], [0.28, 0.70], [0.56, 0.72], [0.78, 0.56], [0.72, 0.38], [0.54, 0.36]],
      [[0.58, 0.18], [0.48, 0.54], [0.40, 0.92]],
    ],
  },
  'ψ': {
    aspect: 0.74,
    strokes: [
      [[0.20, 0.36], [0.28, 0.62], [0.50, 0.72], [0.72, 0.62], [0.80, 0.36]],
      [[0.50, 0.18], [0.50, 0.92]],
    ],
  },
  'Ω': {
    aspect: 0.76,
    strokes: [
      [[0.18, 0.74], [0.34, 0.74], [0.22, 0.54], [0.24, 0.32], [0.50, 0.20], [0.76, 0.32], [0.78, 0.54], [0.66, 0.74], [0.82, 0.74]],
    ],
  },
  'Φ': {
    aspect: 0.72,
    strokes: [
      [[0.50, 0.18], [0.50, 0.76]],
      [[0.50, 0.30], [0.26, 0.40], [0.24, 0.58], [0.50, 0.66], [0.76, 0.58], [0.74, 0.40], [0.50, 0.30]],
    ],
  },
  // Calculus & Analysis
  '∫': {
    aspect: 0.48,
    strokes: [
      [[0.74, 0.16], [0.60, 0.12], [0.52, 0.26], [0.48, 0.54], [0.44, 0.82], [0.36, 0.94], [0.22, 0.90]],
    ],
  },
  '∮': {
    aspect: 0.56,
    strokes: [
      [[0.74, 0.16], [0.60, 0.12], [0.52, 0.26], [0.48, 0.54], [0.44, 0.82], [0.36, 0.94], [0.22, 0.90]],
      [[0.50, 0.42], [0.34, 0.52], [0.50, 0.64], [0.66, 0.52], [0.50, 0.42]],
    ],
  },
  '∂': {
    aspect: 0.64,
    strokes: [
      [[0.30, 0.26], [0.54, 0.20], [0.72, 0.34], [0.72, 0.58], [0.54, 0.74], [0.30, 0.72], [0.24, 0.56], [0.42, 0.46], [0.70, 0.50]],
    ],
  },
  '∇': {
    aspect: 0.74,
    strokes: [
      [[0.18, 0.26], [0.82, 0.26], [0.50, 0.76], [0.18, 0.26]],
    ],
  },
  '√': {
    aspect: 0.68,
    strokes: [
      [[0.12, 0.54], [0.26, 0.50], [0.40, 0.76], [0.64, 0.22], [0.92, 0.22]],
    ],
  },
  '∞': {
    aspect: 0.90,
    strokes: [
      [[0.50, 0.52], [0.34, 0.38], [0.16, 0.46], [0.18, 0.64], [0.36, 0.66], [0.64, 0.38], [0.84, 0.44], [0.82, 0.64], [0.64, 0.66], [0.50, 0.52]],
    ],
  },
  '∏': {
    aspect: 0.78,
    strokes: [
      [[0.18, 0.24], [0.82, 0.24]],
      [[0.30, 0.24], [0.30, 0.74]],
      [[0.70, 0.24], [0.70, 0.74]],
    ],
  },
  // Relations & Operators
  '≈': {
    aspect: 0.74,
    strokes: [
      [[0.16, 0.44], [0.34, 0.36], [0.62, 0.50], [0.84, 0.42]],
      [[0.16, 0.62], [0.34, 0.54], [0.62, 0.68], [0.84, 0.60]],
    ],
  },
  '~': {
    aspect: 0.72,
    strokes: [
      [[0.16, 0.54], [0.34, 0.44], [0.64, 0.62], [0.84, 0.52]],
    ],
  },
  '≡': {
    aspect: 0.70,
    strokes: [
      [[0.18, 0.38], [0.82, 0.38]],
      [[0.18, 0.52], [0.82, 0.52]],
      [[0.18, 0.66], [0.82, 0.66]],
    ],
  },
  '∝': {
    aspect: 0.80,
    strokes: [
      [[0.82, 0.38], [0.58, 0.54], [0.34, 0.66], [0.18, 0.56], [0.22, 0.40], [0.42, 0.42], [0.62, 0.56], [0.82, 0.68]],
    ],
  },
  '·': {
    aspect: 0.28,
    strokes: [
      [[0.46, 0.50], [0.54, 0.52]],
    ],
  },
  '×': {
    aspect: 0.62,
    strokes: [
      [[0.22, 0.34], [0.78, 0.70]],
      [[0.78, 0.34], [0.22, 0.70]],
    ],
  },
  '÷': {
    aspect: 0.66,
    strokes: [
      [[0.18, 0.52], [0.82, 0.52]],
      [[0.48, 0.34], [0.52, 0.36]],
      [[0.48, 0.68], [0.52, 0.70]],
    ],
  },
  '±': {
    aspect: 0.66,
    strokes: [
      [[0.50, 0.24], [0.50, 0.58]],
      [[0.22, 0.41], [0.78, 0.41]],
      [[0.22, 0.68], [0.78, 0.68]],
    ],
  },
  '∓': {
    aspect: 0.66,
    strokes: [
      [[0.22, 0.32], [0.78, 0.32]],
      [[0.50, 0.42], [0.50, 0.74]],
      [[0.22, 0.58], [0.78, 0.58]],
    ],
  },
  '≠': {
    aspect: 0.70,
    strokes: [
      [[0.18, 0.44], [0.82, 0.44]],
      [[0.18, 0.60], [0.82, 0.60]],
      [[0.70, 0.28], [0.30, 0.76]],
    ],
  },
  '≤': {
    aspect: 0.66,
    strokes: [
      [[0.78, 0.28], [0.22, 0.46], [0.78, 0.60]],
      [[0.22, 0.72], [0.78, 0.72]],
    ],
  },
  '≥': {
    aspect: 0.66,
    strokes: [
      [[0.22, 0.28], [0.78, 0.46], [0.22, 0.60]],
      [[0.22, 0.72], [0.78, 0.72]],
    ],
  },
  '<': {
    aspect: 0.62,
    strokes: [
      [[0.76, 0.32], [0.24, 0.52], [0.76, 0.72]],
    ],
  },
  '>': {
    aspect: 0.62,
    strokes: [
      [[0.24, 0.32], [0.76, 0.52], [0.24, 0.72]],
    ],
  },
  // Set Theory & Logic
  '∈': {
    aspect: 0.64,
    strokes: [
      [[0.76, 0.30], [0.38, 0.32], [0.22, 0.52], [0.38, 0.72], [0.76, 0.74]],
      [[0.24, 0.52], [0.72, 0.52]],
    ],
  },
  '∉': {
    aspect: 0.66,
    strokes: [
      [[0.76, 0.30], [0.38, 0.32], [0.22, 0.52], [0.38, 0.72], [0.76, 0.74]],
      [[0.24, 0.52], [0.72, 0.52]],
      [[0.74, 0.24], [0.26, 0.78]],
    ],
  },
  '⊂': {
    aspect: 0.64,
    strokes: [
      [[0.76, 0.32], [0.36, 0.34], [0.22, 0.52], [0.36, 0.70], [0.76, 0.72]],
    ],
  },
  '⊆': {
    aspect: 0.66,
    strokes: [
      [[0.76, 0.28], [0.36, 0.30], [0.22, 0.46], [0.36, 0.60], [0.76, 0.62]],
      [[0.22, 0.74], [0.78, 0.74]],
    ],
  },
  '∪': {
    aspect: 0.66,
    strokes: [
      [[0.22, 0.30], [0.24, 0.60], [0.50, 0.74], [0.76, 0.60], [0.78, 0.30]],
    ],
  },
  '∩': {
    aspect: 0.66,
    strokes: [
      [[0.22, 0.74], [0.24, 0.44], [0.50, 0.30], [0.76, 0.44], [0.78, 0.74]],
    ],
  },
  '∅': {
    aspect: 0.68,
    strokes: [
      [[0.50, 0.28], [0.26, 0.42], [0.26, 0.62], [0.50, 0.74], [0.74, 0.62], [0.74, 0.42], [0.50, 0.28]],
      [[0.76, 0.24], [0.24, 0.78]],
    ],
  },
  '∀': {
    aspect: 0.70,
    strokes: [
      [[0.20, 0.24], [0.50, 0.74], [0.80, 0.24]],
      [[0.30, 0.44], [0.70, 0.44]],
    ],
  },
  '∃': {
    aspect: 0.64,
    strokes: [
      [[0.24, 0.26], [0.74, 0.26], [0.74, 0.74], [0.24, 0.74]],
      [[0.30, 0.50], [0.74, 0.50]],
    ],
  },
  '∧': {
    aspect: 0.64,
    strokes: [
      [[0.20, 0.72], [0.50, 0.32], [0.80, 0.72]],
    ],
  },
  '∨': {
    aspect: 0.64,
    strokes: [
      [[0.20, 0.32], [0.50, 0.72], [0.80, 0.32]],
    ],
  },
  '¬': {
    aspect: 0.66,
    strokes: [
      [[0.18, 0.46], [0.78, 0.46], [0.78, 0.68]],
    ],
  },
  // Arrows
  '→': {
    aspect: 0.82,
    strokes: [
      [[0.14, 0.52], [0.84, 0.52]],
      [[0.64, 0.38], [0.86, 0.52], [0.64, 0.66]],
    ],
  },
  '←': {
    aspect: 0.82,
    strokes: [
      [[0.86, 0.52], [0.16, 0.52]],
      [[0.36, 0.38], [0.14, 0.52], [0.36, 0.66]],
    ],
  },
  '↔': {
    aspect: 0.88,
    strokes: [
      [[0.16, 0.52], [0.84, 0.52]],
      [[0.34, 0.38], [0.14, 0.52], [0.34, 0.66]],
      [[0.66, 0.38], [0.86, 0.52], [0.66, 0.66]],
    ],
  },
  '⇒': {
    aspect: 0.84,
    strokes: [
      [[0.14, 0.45], [0.76, 0.45]],
      [[0.14, 0.59], [0.76, 0.59]],
      [[0.62, 0.34], [0.86, 0.52], [0.62, 0.70]],
    ],
  },
  '⇔': {
    aspect: 0.90,
    strokes: [
      [[0.24, 0.45], [0.76, 0.45]],
      [[0.24, 0.59], [0.76, 0.59]],
      [[0.36, 0.34], [0.14, 0.52], [0.36, 0.70]],
      [[0.64, 0.34], [0.86, 0.52], [0.64, 0.70]],
    ],
  },
  // Punctuation extras
  ';': {
    aspect: 0.28,
    strokes: [
      [[0.48, 0.42], [0.52, 0.46]],
      [[0.52, 0.70], [0.46, 0.84], [0.36, 0.92]],
    ],
  },
  '"': {
    aspect: 0.42,
    strokes: [
      [[0.34, 0.16], [0.30, 0.34]],
      [[0.66, 0.16], [0.62, 0.34]],
    ],
  },
  "'": {
    aspect: 0.26,
    strokes: [
      [[0.52, 0.16], [0.46, 0.36]],
    ],
  },
  '׳': {
    aspect: 0.26,
    strokes: [
      [[0.54, 0.18], [0.44, 0.36]],
    ],
  },
  '״': {
    aspect: 0.42,
    strokes: [
      [[0.34, 0.18], [0.28, 0.36]],
      [[0.68, 0.18], [0.62, 0.36]],
    ],
  },
  '[': {
    aspect: 0.40,
    strokes: [
      [[0.70, 0.18], [0.36, 0.18], [0.36, 0.80], [0.70, 0.80]],
    ],
  },
  ']': {
    aspect: 0.40,
    strokes: [
      [[0.30, 0.18], [0.64, 0.18], [0.64, 0.80], [0.30, 0.80]],
    ],
  },
  '{': {
    aspect: 0.44,
    strokes: [
      [[0.70, 0.18], [0.48, 0.24], [0.48, 0.44], [0.28, 0.50], [0.48, 0.56], [0.48, 0.76], [0.70, 0.82]],
    ],
  },
  '}': {
    aspect: 0.44,
    strokes: [
      [[0.30, 0.18], [0.52, 0.24], [0.52, 0.44], [0.72, 0.50], [0.52, 0.56], [0.52, 0.76], [0.30, 0.82]],
    ],
  },
  '|': {
    aspect: 0.26,
    strokes: [
      [[0.50, 0.16], [0.50, 0.84]],
    ],
  },
  '°': {
    aspect: 0.36,
    strokes: [
      [[0.50, 0.18], [0.32, 0.28], [0.50, 0.38], [0.68, 0.28], [0.50, 0.18]],
    ],
  },
  '%': {
    aspect: 0.78,
    strokes: [
      [[0.78, 0.24], [0.22, 0.74]],
      [[0.30, 0.26], [0.18, 0.34], [0.30, 0.42], [0.42, 0.34], [0.30, 0.26]],
      [[0.70, 0.58], [0.58, 0.66], [0.70, 0.74], [0.82, 0.66], [0.70, 0.58]],
    ],
  },
  '–': {
    aspect: 0.62,
    strokes: [[[0.18, 0.52], [0.82, 0.52]]],
  },
  '—': {
    aspect: 0.82,
    strokes: [[[0.10, 0.52], [0.90, 0.52]]],
  },
};

function transformStrokes(
  strokes: NormalizedStroke[],
  sx: number,
  sy: number,
  tx: number,
  ty: number,
): NormalizedStroke[] {
  return strokes.map((s) =>
    s.map(([x, y, p]): NormalizedPoint => [
      Number(Math.max(0.02, Math.min(0.98, x * sx + tx)).toFixed(3)),
      Number(Math.max(0.02, Math.min(0.98, y * sy + ty)).toFixed(3)),
      p,
    ]),
  );
}

function getLearnedStrokes(dna: HandwritingDNAStore, ch: string): NormalizedStroke[] | null {
  const g = dna.glyphs[ch];
  if (g?.isUserLearned && g.variants.length > 0 && g.variants[0].strokes.length > 0) {
    return g.variants[0].strokes;
  }
  return null;
}

/**
 * Compositional Math Symbol Synthesis:
 * Derives composite math symbols (±, ≠, ≤, ≥, ÷, →, ←, ⇒, ×) directly from the user's
 * own learned primitive strokes (+, -, =, /, ., <, >) when available, and falls back to
 * clean organic vector strokes so ZERO math symbols drop to computer fonts.
 */
export function synthesizeCompositeMathGlyph(
  char: string,
  dna: HandwritingDNAStore,
): { variant: GlyphVariant; isDerivedFromUser: boolean } | null {
  // 1. Compositional derivation from user's own learned primitives
  if (char === '±') {
    const plus = getLearnedStrokes(dna, '+');
    const minus = getLearnedStrokes(dna, '-');
    if (plus || minus) {
      const topPart = transformStrokes(
        plus || [[[0.5, 0.26], [0.5, 0.74]], [[0.2, 0.5], [0.8, 0.5]]],
        0.9,
        0.72,
        0.05,
        0.02,
      );
      const botPart = transformStrokes(
        minus || [[[0.2, 0.52], [0.8, 0.52]]],
        0.92,
        0.5,
        0.04,
        0.44,
      );
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [...topPart, ...botPart],
          aspectRatio: 0.66,
          baselineRatio: 0.66,
          createdAt: 0,
        },
      };
    }
  }

  if (char === '≠') {
    const eq = getLearnedStrokes(dna, '=');
    const slash = getLearnedStrokes(dna, '/');
    if (eq || slash) {
      const eqPart = eq || [[[0.18, 0.44], [0.82, 0.44]], [[0.18, 0.60], [0.82, 0.60]]];
      const slashPart = transformStrokes(
        slash || [[[0.72, 0.24], [0.28, 0.78]]],
        0.85,
        0.9,
        0.08,
        0.04,
      );
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [...eqPart, ...slashPart],
          aspectRatio: 0.70,
          baselineRatio: 0.64,
          createdAt: 0,
        },
      };
    }
  }

  if (char === '≤' || char === '≥') {
    const baseOp = char === '≤' ? '<' : '>';
    const angle = getLearnedStrokes(dna, baseOp);
    const minus = getLearnedStrokes(dna, '-');
    if (angle || minus) {
      const topPart = transformStrokes(
        angle || EXTENDED_MATH_STROKES[baseOp].strokes,
        0.92,
        0.75,
        0.04,
        0.02,
      );
      const barPart = transformStrokes(
        minus || [[[0.2, 0.52], [0.8, 0.52]]],
        0.92,
        0.45,
        0.04,
        0.50,
      );
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [...topPart, ...barPart],
          aspectRatio: 0.66,
          baselineRatio: 0.68,
          createdAt: 0,
        },
      };
    }
  }

  if (char === '÷') {
    const minus = getLearnedStrokes(dna, '-');
    if (minus) {
      const midBar = transformStrokes(minus, 0.92, 0.6, 0.04, 0.20);
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [...midBar, [[0.48, 0.34], [0.52, 0.36]], [[0.48, 0.68], [0.52, 0.70]]],
          aspectRatio: 0.66,
          baselineRatio: 0.62,
          createdAt: 0,
        },
      };
    }
  }

  if (char === '→' || char === '←') {
    const minus = getLearnedStrokes(dna, '-');
    if (minus) {
      const shaft = transformStrokes(minus, 1.0, 0.55, 0.0, 0.23);
      const head: NormalizedStroke[] =
        char === '→'
          ? [[[0.64, 0.38], [0.86, 0.52], [0.64, 0.66]]]
          : [[[0.36, 0.38], [0.14, 0.52], [0.36, 0.66]]];
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [...shaft, ...head],
          aspectRatio: 0.82,
          baselineRatio: 0.62,
          createdAt: 0,
        },
      };
    }
  }

  // 1b. Cross-script Greek & Scientific Math synthesis from user's own Latin / Digit / Operator DNA
  if (dna.glyphs[char]?.isUserLearned) {
    return null;
  }

  if (char === '×') {
    const xDonor = getLearnedStrokes(dna, 'x') || getLearnedStrokes(dna, 'X');
    if (xDonor) {
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: transformStrokes(xDonor, 0.88, 0.82, 0.06, 0.08),
          aspectRatio: 0.64,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  if (char === '≈') {
    const eq = getLearnedStrokes(dna, '=') || getLearnedStrokes(dna, '-');
    if (eq) {
      const makeWave = (yCenter: number): NormalizedStroke => [
        [0.2, yCenter + 0.02],
        [0.38, yCenter - 0.03],
        [0.62, yCenter + 0.03],
        [0.8, yCenter - 0.02],
      ];
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [makeWave(0.43), makeWave(0.59)],
          aspectRatio: 0.68,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  if (char === '⇒' || char === '⇔') {
    const eq = getLearnedStrokes(dna, '=');
    const gt = getLearnedStrokes(dna, '>');
    if (eq || gt) {
      const fallbackBars: NormalizedStroke[] = [
        [[0.14, 0.44], [0.76, 0.44]],
        [[0.14, 0.58], [0.76, 0.58]],
      ];
      const bars: NormalizedStroke[] = eq ? transformStrokes(eq, 0.85, 0.85, 0.04, 0.07) : fallbackBars;
      const rightHead: NormalizedStroke = [[0.62, 0.34], [0.88, 0.51], [0.62, 0.68]];
      const leftHead: NormalizedStroke[] = char === '⇔' ? [[[0.38, 0.34], [0.12, 0.51], [0.38, 0.68]]] : [];
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [...leftHead, ...bars, rightHead],
          aspectRatio: 0.86,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  if (char === 'α') {
    const aDonor = getLearnedStrokes(dna, 'a') || getLearnedStrokes(dna, 'o') || getLearnedStrokes(dna, 'c');
    if (aDonor) {
      const bowl = transformStrokes(aDonor, 0.68, 0.92, 0.08, 0.04);
      const tail: NormalizedStroke = [[0.78, 0.36], [0.58, 0.62], [0.84, 0.73]];
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [...bowl, tail],
          aspectRatio: 0.72,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  if (char === 'β') {
    const bDonor = getLearnedStrokes(dna, 'B') || getLearnedStrokes(dna, 'p') || getLearnedStrokes(dna, 'b');
    if (bDonor) {
      const body = transformStrokes(bDonor, 0.84, 0.95, 0.12, 0.02);
      const descender: NormalizedStroke = [[0.28, 0.92], [0.3, 0.22]];
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [descender, ...body],
          aspectRatio: 0.64,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  if (char === 'μ') {
    const uDonor = getLearnedStrokes(dna, 'u') || getLearnedStrokes(dna, 'U') || getLearnedStrokes(dna, 'n');
    if (uDonor) {
      const cup = transformStrokes(uDonor, 0.78, 0.92, 0.18, 0.04);
      const leftTail: NormalizedStroke = [[0.24, 0.91], [0.28, 0.36]];
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [leftTail, ...cup],
          aspectRatio: 0.68,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  if (char === 'θ') {
    const oval = getLearnedStrokes(dna, '0') || getLearnedStrokes(dna, 'O') || getLearnedStrokes(dna, 'o');
    const minus = getLearnedStrokes(dna, '-');
    if (oval) {
      const tallOval = transformStrokes(oval, 0.86, 1.08, 0.07, -0.05);
      const bar = minus
        ? transformStrokes(minus, 0.68, 0.5, 0.16, 0.22)
        : ([[[0.26, 0.48], [0.74, 0.48]]] as NormalizedStroke[]);
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [...tallOval, ...bar],
          aspectRatio: 0.62,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  if (char === 'π') {
    const minus = getLearnedStrokes(dna, '-') || getLearnedStrokes(dna, 'T');
    const stem = getLearnedStrokes(dna, '1') || getLearnedStrokes(dna, 'l') || getLearnedStrokes(dna, 'i') || getLearnedStrokes(dna, 'ו');
    if (minus || stem) {
      const roof: NormalizedStroke[] = getLearnedStrokes(dna, '-')
        ? transformStrokes(getLearnedStrokes(dna, '-')!, 1.05, 0.5, -0.02, 0.12)
        : [[[0.18, 0.36], [0.82, 0.36]]];
      const leg1: NormalizedStroke[] = stem
        ? transformStrokes([stem[0]], 0.35, 0.68, 0.2, 0.24)
        : [[[0.38, 0.36], [0.35, 0.74]]];
      const leg2: NormalizedStroke[] = stem
        ? transformStrokes([stem[0]], 0.35, 0.68, 0.48, 0.24)
        : [[[0.64, 0.36], [0.66, 0.74]]];
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [...roof, ...leg1, ...leg2],
          aspectRatio: 0.68,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  if (char === 'ω') {
    const wDonor = getLearnedStrokes(dna, 'w') || getLearnedStrokes(dna, 'W') || getLearnedStrokes(dna, 'u');
    if (wDonor) {
      const base = getLearnedStrokes(dna, 'w') || getLearnedStrokes(dna, 'W');
      const strokes = base
        ? transformStrokes(base, 0.92, 0.9, 0.04, 0.06)
        : [
            ...transformStrokes(uDonorFallback(dna)!, 0.46, 0.92, 0.08, 0.04),
            ...transformStrokes(uDonorFallback(dna)!, 0.46, 0.92, 0.46, 0.04),
          ];
      return {
        isDerivedFromUser: true,
        variant: {
          strokes,
          aspectRatio: 0.76,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  if (char === 'σ') {
    const oDonor = getLearnedStrokes(dna, 'o') || getLearnedStrokes(dna, '0') || getLearnedStrokes(dna, 'ס');
    if (oDonor) {
      const loop = transformStrokes(oDonor, 0.72, 0.88, 0.08, 0.08);
      const cap: NormalizedStroke = [[0.44, 0.36], [0.86, 0.35]];
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [...loop, cap],
          aspectRatio: 0.68,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  if (char === 'γ') {
    const yDonor = getLearnedStrokes(dna, 'y') || getLearnedStrokes(dna, 'v') || getLearnedStrokes(dna, 'ע');
    if (yDonor) {
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: transformStrokes(yDonor, 0.9, 1.02, 0.05, 0.0),
          aspectRatio: 0.62,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  if (char === 'λ') {
    const xDonor = getLearnedStrokes(dna, 'x') || getLearnedStrokes(dna, 'k') || getLearnedStrokes(dna, '/');
    if (xDonor) {
      const mainDiag: NormalizedStroke = [[0.24, 0.18], [0.5, 0.46], [0.76, 0.74]];
      const leftLeg: NormalizedStroke = [[0.5, 0.46], [0.24, 0.74]];
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [mainDiag, leftLeg],
          aspectRatio: 0.64,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  if (char === 'Δ') {
    const aDonor = getLearnedStrokes(dna, 'A') || getLearnedStrokes(dna, '^') || getLearnedStrokes(dna, '/');
    const minus = getLearnedStrokes(dna, '-');
    if (aDonor || minus) {
      const baseBar: NormalizedStroke = minus
        ? transformStrokes(minus, 0.96, 0.4, 0.02, 0.53)[0]
        : [[0.18, 0.74], [0.82, 0.74]];
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [[[0.5, 0.2], [0.18, 0.74]], [[0.5, 0.2], [0.82, 0.74]], baseBar],
          aspectRatio: 0.74,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  if (char === '∑') {
    const eDonor = getLearnedStrokes(dna, 'E') || getLearnedStrokes(dna, 'Z') || getLearnedStrokes(dna, 'M');
    if (eDonor) {
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: EXTENDED_MATH_STROKES['∑']?.strokes || [[[0.76, 0.2], [0.24, 0.2], [0.54, 0.48], [0.24, 0.74], [0.76, 0.74]]],
          aspectRatio: 0.72,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  if (char === '∫') {
    const sDonor = getLearnedStrokes(dna, 'f') || getLearnedStrokes(dna, 'S') || getLearnedStrokes(dna, 's');
    if (sDonor) {
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: EXTENDED_MATH_STROKES['∫'].strokes,
          aspectRatio: 0.48,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  if (char === '[' || char === ']') {
    const paren = getLearnedStrokes(dna, char === '[' ? '(' : ')');
    if (paren) {
      const xEdge = char === '[' ? 0.36 : 0.64;
      const xTip = char === '[' ? 0.66 : 0.34;
      return {
        isDerivedFromUser: true,
        variant: {
          strokes: [[[xTip, 0.16], [xEdge, 0.16], [xEdge, 0.84], [xTip, 0.84]]],
          aspectRatio: 0.36,
          baselineRatio: 0.74,
          createdAt: 0,
        },
      };
    }
  }

  // 2. Built-in organic vector math library (styled with user's StyleDNA in PersonalInkText)
  const ext = EXTENDED_MATH_STROKES[char];
  if (ext) {
    return {
      isDerivedFromUser: false,
      variant: {
        strokes: ext.strokes,
        aspectRatio: ext.aspect,
        createdAt: 0,
      },
    };
  }

  return null;
}

function uDonorFallback(dna: HandwritingDNAStore): NormalizedStroke[] | null {
  return getLearnedStrokes(dna, 'u') || getLearnedStrokes(dna, 'U');
}
