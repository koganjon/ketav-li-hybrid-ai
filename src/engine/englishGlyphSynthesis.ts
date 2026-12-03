import {
  CANONICAL_BASELINE_Y,
  CANONICAL_X_HEIGHT_EM,
  selectBestGlyphVariant,
  type GlyphVariant,
  type HandwritingDNAStore,
} from './handwritingDNA';
import type { NormalizedPoint, NormalizedStroke } from './hebrewLetters';

export interface SynthesizedEnglishGlyph {
  variant: GlyphVariant;
  isDerivedFromUser: true;
  donorChar: string;
}

const UPPERCASE_EM_HEIGHT = 0.56;
const ASCENDER_TOP_Y = 0.18;
const DESCENDER_BOT_Y = 0.9;
const HOMOMORPHIC_CASE_CHARS = new Set(['c', 'k', 'o', 'p', 's', 'u', 'v', 'w', 'x', 'z']);

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function getBounds(strokes: NormalizedStroke[]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let sumP = 0;
  let count = 0;
  for (const st of strokes) {
    for (const pt of st) {
      if (pt[0] < minX) minX = pt[0];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
      sumP += typeof pt[2] === 'number' ? pt[2] : 1;
      count++;
    }
  }
  return {
    minX: Number.isFinite(minX) ? minX : 0.2,
    maxX: Number.isFinite(maxX) ? maxX : 0.8,
    minY: Number.isFinite(minY) ? minY : 0.34,
    maxY: Number.isFinite(maxY) ? maxY : CANONICAL_BASELINE_Y,
    avgP: count > 0 ? Number((sumP / count).toFixed(2)) : 1,
  };
}

function getLearnedVariant(dna: HandwritingDNAStore, ch: string): GlyphVariant | null {
  const g = dna.glyphs[ch];
  if (!g || !g.isUserLearned || g.variants.length === 0) return null;
  return selectBestGlyphVariant(g.variants, 0);
}

function mapBox(
  strokes: NormalizedStroke[],
  targetMinX: number,
  targetMaxX: number,
  targetMinY: number,
  targetMaxY: number,
): NormalizedStroke[] {
  const b = getBounds(strokes);
  const sx = Math.max(0.06, b.maxX - b.minX);
  const sy = Math.max(0.06, b.maxY - b.minY);
  return strokes.map((st) =>
    st.map((pt): NormalizedPoint => [
      Number(clamp(targetMinX + ((pt[0] - b.minX) / sx) * (targetMaxX - targetMinX), 0.03, 0.97).toFixed(3)),
      Number(clamp(targetMinY + ((pt[1] - b.minY) / sy) * (targetMaxY - targetMinY), 0.03, 0.97).toFixed(3)),
      pt[2],
    ]),
  );
}

function buildUserStemStroke(
  dna: HandwritingDNAStore,
  xPos: number,
  topY: number,
  botY: number,
  fallbackP = 1,
): { stroke: NormalizedStroke; donor: string | null } {
  const stemCandidates = ['l', 'i', '1', 'I', 't', 'h', 'n'];
  for (const ch of stemCandidates) {
    const v = getLearnedVariant(dna, ch);
    if (v && v.strokes.length > 0) {
      // Pick most vertical stroke
      let best = v.strokes[0];
      let bestSpanY = 0;
      for (const st of v.strokes) {
        const b = getBounds([st]);
        if (b.maxY - b.minY > bestSpanY) {
          bestSpanY = b.maxY - b.minY;
          best = st;
        }
      }
      const mapped = mapBox([best], xPos - 0.04, xPos + 0.04, topY, botY)[0];
      return { stroke: mapped, donor: ch };
    }
  }
  return {
    stroke: [
      [Number(xPos.toFixed(3)), Number(topY.toFixed(3)), fallbackP],
      [Number(xPos.toFixed(3)), Number(botY.toFixed(3)), fallbackP],
    ],
    donor: null,
  };
}

/**
 * Synthesizes missing English letters (`a–z`, `A–Z`) from the user's own learned donor strokes:
 * 1. Homomorphic uppercase/lowercase scaling (`C↔c`, `K↔k`, `O↔o`, `P↔p`, `S↔s`, `U↔u`, `V↔v`, `W↔w`, `X↔x`, `Z↔z`)
 * 2. Stem + Arch family (`n ↔ h ↔ m ↔ r ↔ u`)
 * 3. Bowl + Stem family (`o`/`c` + user stem → `a, d, g, q, b`)
 * 4. Crossbar & Capital stem family (`l`/`i` + `-` → `t, f, I, L, T`, `F ↔ E`, `P → R`)
 *
 * Always returns `null` when `char` is already user-learned so authentic ink wins.
 */
export function synthesizeMissingEnglishGlyph(
  char: string,
  dna: HandwritingDNAStore,
): SynthesizedEnglishGlyph | null {
  if (!char || char.length !== 1 || !/[a-zA-Z]/.test(char)) return null;
  if (dna.glyphs[char]?.isUserLearned) return null;

  const lower = char.toLowerCase();
  const isTargetUpper = char === char.toUpperCase();

  // 1. Homomorphic case pairs (preserves exact cap-height 0.56 EM & x-height 0.40 EM)
  if (HOMOMORPHIC_CASE_CHARS.has(lower)) {
    const donorChar = isTargetUpper ? lower : char.toUpperCase();
    const donor = getLearnedVariant(dna, donorChar);
    if (donor) {
      const b = getBounds(donor.strokes);
      const span = Math.max(0.1, b.maxY - b.minY);

      if (lower === 'p') {
        const targetTop = isTargetUpper ? CANONICAL_BASELINE_Y - UPPERCASE_EM_HEIGHT : 0.34;
        const targetBottom = isTargetUpper ? CANONICAL_BASELINE_Y : DESCENDER_BOT_Y;
        const targetSpan = targetBottom - targetTop;
        const scaleY = targetSpan / span;
        const strokes: NormalizedStroke[] = donor.strokes.map((st) =>
          st.map((pt): NormalizedPoint => [
            pt[0],
            Number(clamp(targetTop + (pt[1] - b.minY) * scaleY, 0.04, 0.95).toFixed(3)),
            pt[2],
          ]),
        );
        const aspectScale = isTargetUpper ? 1.12 : 0.88;
        return {
          variant: {
            ...donor,
            strokes,
            aspectRatio: Number(clamp((donor.aspectRatio || 0.45) * aspectScale, 0.2, 1.8).toFixed(3)),
            baselineRatio: CANONICAL_BASELINE_Y,
            createdAt: donor.createdAt,
          },
          isDerivedFromUser: true,
          donorChar,
        };
      }

      const targetH = isTargetUpper
        ? UPPERCASE_EM_HEIGHT
        : lower === 'k'
          ? UPPERCASE_EM_HEIGHT
          : CANONICAL_X_HEIGHT_EM;
      const scaleY = clamp(targetH / span, 0.55, 1.75);
      const strokes: NormalizedStroke[] = donor.strokes.map((st) =>
        st.map((pt): NormalizedPoint => {
          const ny = CANONICAL_BASELINE_Y - (b.maxY - pt[1]) * scaleY;
          return [pt[0], Number(clamp(ny, 0.04, 0.95).toFixed(3)), pt[2]];
        }),
      );
      const nextAspect = Number(clamp((donor.aspectRatio || 0.48) * scaleY, 0.18, 2.2).toFixed(3));

      return {
        variant: {
          ...donor,
          strokes,
          aspectRatio: nextAspect,
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: donor.createdAt,
        },
        isDerivedFromUser: true,
        donorChar,
      };
    }
  }

  // 2. Stem + Arch lowercase family: n -> h, m, r, u (and h -> n)
  if (char === 'h') {
    const nDonor = getLearnedVariant(dna, 'n');
    if (nDonor) {
      const arch = mapBox(nDonor.strokes, 0.24, 0.82, 0.34, CANONICAL_BASELINE_Y);
      const stem = buildUserStemStroke(dna, 0.25, ASCENDER_TOP_Y, CANONICAL_BASELINE_Y, getBounds(nDonor.strokes).avgP);
      return {
        variant: {
          ...nDonor,
          strokes: [stem.stroke, ...arch],
          aspectRatio: Number(clamp(nDonor.aspectRatio || 0.52, 0.38, 0.72).toFixed(3)),
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: nDonor.createdAt,
        },
        isDerivedFromUser: true,
        donorChar: 'n',
      };
    }
  }

  if (char === 'n') {
    const hDonor = getLearnedVariant(dna, 'h');
    if (hDonor) {
      const b = getBounds(hDonor.strokes);
      const clipped: NormalizedStroke[] = hDonor.strokes.map((st) =>
        st.map((pt): NormalizedPoint => [pt[0], Number(clamp(pt[1], 0.34, CANONICAL_BASELINE_Y).toFixed(3)), pt[2]]),
      );
      return {
        variant: {
          ...hDonor,
          strokes: clipped,
          aspectRatio: Number(clamp((hDonor.aspectRatio || 0.52) * 1.05, 0.4, 0.75).toFixed(3)),
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: hDonor.createdAt || b.minY,
        },
        isDerivedFromUser: true,
        donorChar: 'h',
      };
    }
    const uDonor = getLearnedVariant(dna, 'u');
    if (uDonor) {
      const b = getBounds(uDonor.strokes);
      const flipped: NormalizedStroke[] = uDonor.strokes.map((st) =>
        st.map((pt): NormalizedPoint => [
          Number(clamp(b.maxX - (pt[0] - b.minX), 0.12, 0.88).toFixed(3)),
          Number(clamp(b.maxY - (pt[1] - b.minY), 0.32, CANONICAL_BASELINE_Y).toFixed(3)),
          pt[2],
        ]),
      );
      return {
        variant: {
          ...uDonor,
          strokes: flipped,
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: uDonor.createdAt,
        },
        isDerivedFromUser: true,
        donorChar: 'u',
      };
    }
  }

  if (char === 'm') {
    const donorChar = getLearnedVariant(dna, 'n') ? 'n' : getLearnedVariant(dna, 'h') ? 'h' : null;
    if (donorChar) {
      const donor = getLearnedVariant(dna, donorChar)!;
      const arch1 = mapBox(donor.strokes, 0.12, 0.52, 0.34, CANONICAL_BASELINE_Y);
      const arch2 = mapBox(donor.strokes, 0.50, 0.90, 0.35, CANONICAL_BASELINE_Y);
      return {
        variant: {
          ...donor,
          strokes: [...arch1, ...arch2],
          aspectRatio: Number(clamp((donor.aspectRatio || 0.5) * 1.48, 0.62, 1.05).toFixed(3)),
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: donor.createdAt,
        },
        isDerivedFromUser: true,
        donorChar,
      };
    }
  }

  if (char === 'r') {
    const donorChar = getLearnedVariant(dna, 'n') ? 'n' : getLearnedVariant(dna, 'h') ? 'h' : null;
    if (donorChar) {
      const donor = getLearnedVariant(dna, donorChar)!;
      // Keep left stem + shoulder arch, stop right leg high near 0.44
      const mapped = mapBox(donor.strokes, 0.24, 0.78, 0.34, CANONICAL_BASELINE_Y);
      const trimmed: NormalizedStroke[] = mapped.map((st) =>
        st.filter((pt) => !(pt[0] > 0.58 && pt[1] > 0.48)),
      ).filter((st) => st.length >= 2);
      if (trimmed.length > 0) {
        return {
          variant: {
            ...donor,
            strokes: trimmed,
            aspectRatio: 0.42,
            baselineRatio: CANONICAL_BASELINE_Y,
            createdAt: donor.createdAt,
          },
          isDerivedFromUser: true,
          donorChar,
        };
      }
    }
  }

  if (char === 'u') {
    const nDonor = getLearnedVariant(dna, 'n');
    if (nDonor) {
      const b = getBounds(nDonor.strokes);
      const inverted: NormalizedStroke[] = nDonor.strokes.map((st) =>
        st.map((pt): NormalizedPoint => [
          Number(clamp(b.maxX - (pt[0] - b.minX), 0.14, 0.86).toFixed(3)),
          Number(clamp(b.maxY - (pt[1] - b.minY), 0.34, CANONICAL_BASELINE_Y).toFixed(3)),
          pt[2],
        ]),
      );
      return {
        variant: {
          ...nDonor,
          strokes: inverted,
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: nDonor.createdAt,
        },
        isDerivedFromUser: true,
        donorChar: 'n',
      };
    }
  }

  // 3. Bowl + Stem family: o/c + user stem -> a, d, g, q, b
  if (char === 'a' || char === 'd' || char === 'g' || char === 'q' || char === 'b') {
    const bowlChar = getLearnedVariant(dna, 'o')
      ? 'o'
      : getLearnedVariant(dna, 'c')
        ? 'c'
        : getLearnedVariant(dna, 'O')
          ? 'O'
          : null;
    if (bowlChar) {
      const bowlVar = getLearnedVariant(dna, bowlChar)!;
      const p = getBounds(bowlVar.strokes).avgP;
      const isLeftStem = char === 'b';
      const bowlStrokes = isLeftStem
        ? mapBox(bowlVar.strokes, 0.25, 0.84, 0.35, CANONICAL_BASELINE_Y)
        : mapBox(bowlVar.strokes, 0.16, 0.74, 0.35, CANONICAL_BASELINE_Y);

      let stemTop = 0.34;
      let stemBot = CANONICAL_BASELINE_Y;
      const stemX = isLeftStem ? 0.24 : 0.75;
      if (char === 'd' || char === 'b') {
        stemTop = ASCENDER_TOP_Y;
      } else if (char === 'g' || char === 'q') {
        stemBot = DESCENDER_BOT_Y;
      }

      const stem = buildUserStemStroke(dna, stemX, stemTop, stemBot, p);
      let extraHook: NormalizedStroke[] = [];
      if (char === 'g') {
        extraHook = [[[0.75, DESCENDER_BOT_Y, p], [0.56, 0.93, p], [0.36, 0.87, p]]];
      }

      return {
        variant: {
          ...bowlVar,
          strokes: isLeftStem ? [stem.stroke, ...bowlStrokes] : [...bowlStrokes, stem.stroke, ...extraHook],
          aspectRatio: 0.54,
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: bowlVar.createdAt,
        },
        isDerivedFromUser: true,
        donorChar: bowlChar,
      };
    }
  }

  // 4. Crossbar & Stem family: t, f, L, T, I, E, F, R
  if (char === 't' || char === 'f') {
    const stem = buildUserStemStroke(dna, 0.46, 0.2, CANONICAL_BASELINE_Y, 1);
    const minus = getLearnedVariant(dna, '-');
    if (stem.donor || minus) {
      const barY = 0.38;
      const crossbar: NormalizedStroke = minus
        ? mapBox(minus.strokes, 0.24, 0.74, barY - 0.01, barY + 0.01)[0]
        : [[0.24, barY, 1], [0.74, barY, 1]];
      const topHook: NormalizedStroke[] =
        char === 'f' ? [[[0.46, 0.2, 1], [0.58, 0.16, 1], [0.7, 0.2, 1]]] : [];
      return {
        variant: {
          strokes: [...topHook, stem.stroke, crossbar],
          aspectRatio: 0.42,
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: 0,
        },
        isDerivedFromUser: true,
        donorChar: stem.donor || '-',
      };
    }
  }

  if (char === 'T' || char === 'L' || char === 'I') {
    const stemX = char === 'L' ? 0.26 : 0.5;
    const stem = buildUserStemStroke(dna, stemX, ASCENDER_TOP_Y, CANONICAL_BASELINE_Y, 1);
    const minus = getLearnedVariant(dna, '-');
    if (stem.donor || minus) {
      const extras: NormalizedStroke[] = [];
      if (char === 'T') {
        extras.push(
          minus
            ? mapBox(minus.strokes, 0.16, 0.84, ASCENDER_TOP_Y - 0.01, ASCENDER_TOP_Y + 0.01)[0]
            : [[0.16, ASCENDER_TOP_Y, 1], [0.84, ASCENDER_TOP_Y, 1]],
        );
      } else if (char === 'L') {
        extras.push([[0.26, CANONICAL_BASELINE_Y, 1], [0.78, CANONICAL_BASELINE_Y, 1]]);
      }
      return {
        variant: {
          strokes: [stem.stroke, ...extras],
          aspectRatio: char === 'I' ? 0.3 : 0.54,
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: 0,
        },
        isDerivedFromUser: true,
        donorChar: stem.donor || '-',
      };
    }
  }

  if (char === 'E' && getLearnedVariant(dna, 'F')) {
    const fVar = getLearnedVariant(dna, 'F')!;
    const p = getBounds(fVar.strokes).avgP;
    const baseBar: NormalizedStroke = [[0.24, CANONICAL_BASELINE_Y, p], [0.78, CANONICAL_BASELINE_Y, p]];
    return {
      variant: {
        ...fVar,
        strokes: [...fVar.strokes, baseBar],
        baselineRatio: CANONICAL_BASELINE_Y,
        createdAt: fVar.createdAt,
      },
      isDerivedFromUser: true,
      donorChar: 'F',
    };
  }

  if (char === 'R') {
    const pDonor = getLearnedVariant(dna, 'P') || getLearnedVariant(dna, 'p');
    if (pDonor) {
      const upperP = mapBox(pDonor.strokes, 0.22, 0.78, ASCENDER_TOP_Y, CANONICAL_BASELINE_Y);
      const p = getBounds(upperP).avgP;
      const leg: NormalizedStroke = [[0.48, 0.48, p], [0.78, CANONICAL_BASELINE_Y, p]];
      return {
        variant: {
          ...pDonor,
          strokes: [...upperP, leg],
          aspectRatio: 0.58,
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: pDonor.createdAt,
        },
        isDerivedFromUser: true,
        donorChar: getLearnedVariant(dna, 'P') ? 'P' : 'p',
      };
    }
  }

  return null;
}
