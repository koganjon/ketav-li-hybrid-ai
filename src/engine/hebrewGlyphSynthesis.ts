import {
  CANONICAL_BASELINE_Y,
  CANONICAL_TOP_Y,
  selectBestGlyphVariant,
  type GlyphVariant,
  type HandwritingDNAStore,
} from './handwritingDNA';
import type { NormalizedPoint, NormalizedStroke } from './hebrewLetters';

export interface SynthesizedHebrewGlyph {
  variant: GlyphVariant;
  isDerivedFromUser: true;
  donorChars: string[];
}

const DESCENDER_TARGET_Y = 0.9;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function getLearnedVariant(dna: HandwritingDNAStore, ch: string): GlyphVariant | null {
  const g = dna.glyphs[ch];
  if (!g || !g.isUserLearned || g.variants.length === 0) return null;
  return selectBestGlyphVariant(g.variants, 0);
}

function getStrokeBounds(strokes: NormalizedStroke[]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let avgP = 0;
  let count = 0;
  for (const st of strokes) {
    for (const pt of st) {
      if (pt[0] < minX) minX = pt[0];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
      avgP += typeof pt[2] === 'number' ? pt[2] : 1;
      count++;
    }
  }
  return {
    minX: Number.isFinite(minX) ? minX : 0.2,
    maxX: Number.isFinite(maxX) ? maxX : 0.8,
    minY: Number.isFinite(minY) ? minY : CANONICAL_TOP_Y,
    maxY: Number.isFinite(maxY) ? maxY : CANONICAL_BASELINE_Y,
    avgP: count > 0 ? Number((avgP / count).toFixed(2)) : 1,
  };
}

function extendEndpointDownward(
  strokes: NormalizedStroke[],
  targetY: number,
  preferRightSide: boolean,
): NormalizedStroke[] {
  const cloned: NormalizedStroke[] = strokes.map((st) =>
    st.map((pt): NormalizedPoint => [pt[0], pt[1], pt[2]]),
  );
  if (cloned.length === 0) return cloned;

  // Locate the best downward-extending stroke endpoint
  let bestStrokeIdx = 0;
  let bestAtEnd = true;
  let bestScore = -Infinity;

  for (let si = 0; si < cloned.length; si++) {
    const st = cloned[si];
    if (st.length === 0) continue;
    const candidates: Array<{ pt: NormalizedPoint; atEnd: boolean }> = [
      { pt: st[st.length - 1], atEnd: true },
      { pt: st[0], atEnd: false },
    ];
    for (const c of candidates) {
      const sideBias = preferRightSide ? c.pt[0] * 0.35 : (1 - c.pt[0]) * 0.2;
      const score = c.pt[1] + sideBias;
      if (score > bestScore) {
        bestScore = score;
        bestStrokeIdx = si;
        bestAtEnd = c.atEnd;
      }
    }
  }

  const targetStroke = cloned[bestStrokeIdx];
  const anchor = bestAtEnd ? targetStroke[targetStroke.length - 1] : targetStroke[0];
  if (anchor[1] >= targetY - 0.03) {
    return cloned;
  }

  // Estimate natural local slant from the last 2 points if available
  let dxPerY = 0;
  if (targetStroke.length >= 2) {
    const prev = bestAtEnd
      ? targetStroke[targetStroke.length - 2]
      : targetStroke[1];
    const dy = anchor[1] - prev[1];
    if (Math.abs(dy) > 0.04) {
      dxPerY = clamp((anchor[0] - prev[0]) / dy, -0.25, 0.25);
    }
  }

  const pVal = typeof anchor[2] === 'number' ? anchor[2] : 1;
  const steps = 3;
  const tail: NormalizedPoint[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const ny = anchor[1] + (targetY - anchor[1]) * t;
    const nx = clamp(anchor[0] + dxPerY * (ny - anchor[1]), 0.06, 0.94);
    const np = Number(clamp(pVal * (1 - t * 0.14), 0.65, 1.45).toFixed(2));
    tail.push([Number(nx.toFixed(3)), Number(ny.toFixed(3)), np]);
  }

  if (bestAtEnd) {
    cloned[bestStrokeIdx] = [...targetStroke, ...tail];
  } else {
    cloned[bestStrokeIdx] = [...tail.reverse(), ...targetStroke];
  }
  return cloned;
}

/**
 * Synthesizes missing Hebrew letters from the user's own learned donor strokes
 * (e.g. ך from ר/ד, ף from פ, ץ from צ, ן from ו, ז from ו, ר↔ד) so fewer letters
 * fall back to a generic font early in onboarding.
 *
 * Always returns `null` when the target character is already user-learned so real
 * user strokes always take priority.
 */
export function synthesizeMissingHebrewGlyph(
  char: string,
  dna: HandwritingDNAStore,
): SynthesizedHebrewGlyph | null {
  if (!char || dna.glyphs[char]?.isUserLearned) {
    return null;
  }

  // 1. ך (final kaf) from ר or ד (extend rightmost vertical stem below baseline)
  if (char === 'ך') {
    const donorChar = getLearnedVariant(dna, 'ר') ? 'ר' : getLearnedVariant(dna, 'ד') ? 'ד' : null;
    if (!donorChar) return null;
    const donor = getLearnedVariant(dna, donorChar)!;
    const strokes = extendEndpointDownward(donor.strokes, DESCENDER_TARGET_Y, true);
    return {
      variant: {
        ...donor,
        strokes,
        baselineRatio: CANONICAL_BASELINE_Y,
        createdAt: donor.createdAt,
      },
      isDerivedFromUser: true,
      donorChars: [donorChar],
    };
  }

  // 2. ף (final pe) from פ (keep user's פ head and drop descending leg)
  if (char === 'ף') {
    const donor = getLearnedVariant(dna, 'פ');
    if (!donor) return null;
    const strokes = extendEndpointDownward(donor.strokes, DESCENDER_TARGET_Y, true);
    return {
      variant: {
        ...donor,
        strokes,
        baselineRatio: CANONICAL_BASELINE_Y,
        createdAt: donor.createdAt,
      },
      isDerivedFromUser: true,
      donorChars: ['פ'],
    };
  }

  // 3. ץ (final tsadi) from צ (extend primary stem below baseline)
  if (char === 'ץ') {
    const donor = getLearnedVariant(dna, 'צ');
    if (!donor) return null;
    const strokes = extendEndpointDownward(donor.strokes, DESCENDER_TARGET_Y, false);
    return {
      variant: {
        ...donor,
        strokes,
        baselineRatio: CANONICAL_BASELINE_Y,
        createdAt: donor.createdAt,
      },
      isDerivedFromUser: true,
      donorChars: ['צ'],
    };
  }

  // 4. ן (final nun) from ו (stretch user's vertical stem down to descender line)
  if (char === 'ן') {
    const donor = getLearnedVariant(dna, 'ו');
    if (!donor) return null;
    const b = getStrokeBounds(donor.strokes);
    const span = Math.max(0.12, b.maxY - b.minY);
    const scaleY = clamp((DESCENDER_TARGET_Y - b.minY) / span, 1.05, 1.85);
    const strokes: NormalizedStroke[] = donor.strokes.map((st) =>
      st.map((pt): NormalizedPoint => [
        pt[0],
        Number(clamp(b.minY + (pt[1] - b.minY) * scaleY, 0.04, 0.95).toFixed(3)),
        pt[2],
      ]),
    );
    return {
      variant: {
        ...donor,
        strokes,
        baselineRatio: CANONICAL_BASELINE_Y,
        createdAt: donor.createdAt,
      },
      isDerivedFromUser: true,
      donorChars: ['ו'],
    };
  }

  // 5. ז (zayin) from ו + subtle top crown matching user pressure
  if (char === 'ז') {
    const donor = getLearnedVariant(dna, 'ו');
    if (!donor) return null;
    const b = getStrokeBounds(donor.strokes);
    const topY = clamp(b.minY, 0.2, 0.45);
    const crownStroke: NormalizedStroke = [
      [Number(clamp(b.minX - 0.16, 0.08, 0.45).toFixed(3)), Number(clamp(topY - 0.01, 0.08, 0.5).toFixed(3)), b.avgP],
      [Number(clamp((b.minX + b.maxX) * 0.5, 0.25, 0.75).toFixed(3)), Number(topY.toFixed(3)), b.avgP],
      [Number(clamp(b.maxX + 0.16, 0.55, 0.92).toFixed(3)), Number(clamp(topY + 0.01, 0.08, 0.52).toFixed(3)), b.avgP],
    ];
    return {
      variant: {
        ...donor,
        strokes: [crownStroke, ...donor.strokes],
        aspectRatio: Number(clamp((donor.aspectRatio || 0.22) * 1.25, 0.2, 0.55).toFixed(3)),
        baselineRatio: CANONICAL_BASELINE_Y,
        createdAt: donor.createdAt,
      },
      isDerivedFromUser: true,
      donorChars: ['ו'],
    };
  }

  // 6. ד from ר (add subtle top-right overhang roof)
  if (char === 'ד') {
    const donor = getLearnedVariant(dna, 'ר');
    if (!donor) return null;
    const b = getStrokeBounds(donor.strokes);
    const topY = clamp(b.minY, 0.2, 0.48);
    const overhang: NormalizedStroke = [
      [Number(clamp(b.maxX - 0.06, 0.5, 0.85).toFixed(3)), Number(topY.toFixed(3)), b.avgP],
      [Number(clamp(b.maxX + 0.12, 0.65, 0.96).toFixed(3)), Number(topY.toFixed(3)), b.avgP],
    ];
    return {
      variant: {
        ...donor,
        strokes: [...donor.strokes, overhang],
        aspectRatio: Number(clamp((donor.aspectRatio || 0.4) * 1.08, 0.22, 0.8).toFixed(3)),
        baselineRatio: CANONICAL_BASELINE_Y,
        createdAt: donor.createdAt,
      },
      isDerivedFromUser: true,
      donorChars: ['ר'],
    };
  }

  // 7. ר from ד or כ (trim bottom base or overhang corner while preserving user's authentic top-right arch)
  if (char === 'ר') {
    const dDonor = getLearnedVariant(dna, 'ד');
    if (dDonor) {
      const primary = dDonor.strokes.length > 1 ? dDonor.strokes.slice(0, -1) : dDonor.strokes;
      return {
        variant: {
          ...dDonor,
          strokes: primary.map((st) => st.map((pt): NormalizedPoint => [Number(clamp(pt[0], 0.12, 0.86).toFixed(3)), pt[1], pt[2]])),
          aspectRatio: Number(clamp((dDonor.aspectRatio || 0.44) * 0.92, 0.22, 0.72).toFixed(3)),
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: dDonor.createdAt,
        },
        isDerivedFromUser: true,
        donorChars: ['ד'],
      };
    }
    const kDonor = getLearnedVariant(dna, 'כ');
    if (kDonor) {
      const b = getStrokeBounds(kDonor.strokes);
      const cutY = b.minY + (b.maxY - b.minY) * 0.82;
      const trimmed: NormalizedStroke[] = kDonor.strokes.map((st) =>
        st.map((pt): NormalizedPoint => [
          pt[1] > cutY ? Number(clamp(pt[0] + 0.14, 0.25, 0.88).toFixed(3)) : pt[0],
          pt[1],
          pt[2],
        ]),
      );
      return {
        variant: {
          ...kDonor,
          strokes: trimmed,
          aspectRatio: Number(clamp((kDonor.aspectRatio || 0.48) * 0.88, 0.24, 0.72).toFixed(3)),
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: kDonor.createdAt,
        },
        isDerivedFromUser: true,
        donorChars: ['כ'],
      };
    }
  }

  // 8. ב <-> כ morphological family (shared rounded right arch + flat bottom base)
  if (char === 'ב') {
    const donor = getLearnedVariant(dna, 'כ');
    if (donor) {
      const b = getStrokeBounds(donor.strokes);
      const baseY = clamp(b.maxY, 0.66, 0.76);
      const heel: NormalizedStroke = [
        [Number(clamp(b.maxX - 0.04, 0.55, 0.86).toFixed(3)), Number(baseY.toFixed(3)), b.avgP],
        [Number(clamp(b.maxX + 0.14, 0.72, 0.96).toFixed(3)), Number(baseY.toFixed(3)), b.avgP],
      ];
      return {
        variant: {
          ...donor,
          strokes: [...donor.strokes, heel],
          aspectRatio: Number(clamp((donor.aspectRatio || 0.52) * 1.12, 0.32, 0.86).toFixed(3)),
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: donor.createdAt,
        },
        isDerivedFromUser: true,
        donorChars: ['כ'],
      };
    }
  }

  if (char === 'כ') {
    const donor = getLearnedVariant(dna, 'ב');
    if (donor) {
      const primary = donor.strokes.length > 1 ? donor.strokes.slice(0, 1) : donor.strokes;
      const b = getStrokeBounds(primary);
      const soft: NormalizedStroke[] = primary.map((st) =>
        st.map((pt): NormalizedPoint => [
          pt[1] > b.maxY - 0.06 ? Number(clamp(pt[0], 0.14, 0.82).toFixed(3)) : pt[0],
          pt[1],
          pt[2],
        ]),
      );
      return {
        variant: {
          ...donor,
          strokes: soft,
          aspectRatio: Number(clamp((donor.aspectRatio || 0.56) * 0.9, 0.28, 0.78).toFixed(3)),
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: donor.createdAt,
        },
        isDerivedFromUser: true,
        donorChars: ['ב'],
      };
    }
  }

  // 9. ה <-> ח <-> ת morphological family (shared roof + right leg; detached/closed/footed left leg)
  if (char === 'ה') {
    const donorChar = getLearnedVariant(dna, 'ח') ? 'ח' : getLearnedVariant(dna, 'ת') ? 'ת' : getLearnedVariant(dna, 'ר') ? 'ר' : null;
    if (donorChar) {
      const donor = getLearnedVariant(dna, donorChar)!;
      const b = getStrokeBounds(donor.strokes);
      const leftX = clamp(b.minX + 0.06, 0.18, 0.36);
      const detachedLeg: NormalizedStroke = [
        [Number(leftX.toFixed(3)), Number(clamp(b.minY + (b.maxY - b.minY) * 0.44, 0.46, 0.58).toFixed(3)), b.avgP],
        [Number(clamp(leftX - 0.02, 0.14, 0.36).toFixed(3)), Number(clamp(b.maxY, 0.68, 0.76).toFixed(3)), b.avgP],
      ];
      const roofAndRight: NormalizedStroke[] =
        donorChar === 'ר'
          ? donor.strokes.map((st) =>
              st.map((pt): NormalizedPoint => [Number(clamp(0.24 + pt[0] * 0.66, 0.2, 0.92).toFixed(3)), pt[1], pt[2]]),
            )
          : donor.strokes.map((st) =>
              st.map((pt): NormalizedPoint =>
                pt[0] < 0.38 && pt[1] > b.minY + 0.06
                  ? [pt[0], Number(clamp(0.48 + (pt[1] - b.minY) * 0.62, 0.48, 0.75).toFixed(3)), pt[2]]
                  : pt,
              ),
            );
      return {
        variant: {
          ...donor,
          strokes: donorChar === 'ר' ? [...roofAndRight, detachedLeg] : roofAndRight,
          aspectRatio: Number(clamp(donor.aspectRatio || 0.62, 0.42, 0.88).toFixed(3)),
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: donor.createdAt,
        },
        isDerivedFromUser: true,
        donorChars: [donorChar],
      };
    }
  }

  if (char === 'ח') {
    const donorChar = getLearnedVariant(dna, 'ה') ? 'ה' : getLearnedVariant(dna, 'ר') ? 'ר' : null;
    if (donorChar) {
      const donor = getLearnedVariant(dna, donorChar)!;
      const b = getStrokeBounds(donor.strokes);
      const leftLeg: NormalizedStroke = [
        [Number(clamp(b.minX + 0.04, 0.18, 0.34).toFixed(3)), Number(clamp(b.minY + 0.02, 0.32, 0.44).toFixed(3)), b.avgP],
        [Number(clamp(b.minX + 0.02, 0.16, 0.34).toFixed(3)), Number(clamp(b.maxY, 0.68, 0.76).toFixed(3)), b.avgP],
      ];
      const baseStrokes =
        donorChar === 'ה' && donor.strokes.length > 1
          ? [...donor.strokes.slice(0, -1), leftLeg]
          : [...donor.strokes, leftLeg];
      return {
        variant: {
          ...donor,
          strokes: baseStrokes,
          aspectRatio: Number(clamp(donor.aspectRatio || 0.62, 0.42, 0.88).toFixed(3)),
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: donor.createdAt,
        },
        isDerivedFromUser: true,
        donorChars: [donorChar],
      };
    }
  }

  if (char === 'ת') {
    const donorChar = getLearnedVariant(dna, 'ח') ? 'ח' : getLearnedVariant(dna, 'ה') ? 'ה' : null;
    if (donorChar) {
      const donor = getLearnedVariant(dna, donorChar)!;
      const b = getStrokeBounds(donor.strokes);
      const footY = clamp(b.maxY, 0.68, 0.76);
      const leftFoot: NormalizedStroke = [
        [Number(clamp(b.minX + 0.08, 0.22, 0.38).toFixed(3)), Number(clamp(b.minY + 0.04, 0.34, 0.46).toFixed(3)), b.avgP],
        [Number(clamp(b.minX + 0.06, 0.2, 0.36).toFixed(3)), Number(footY.toFixed(3)), b.avgP],
        [Number(clamp(b.minX - 0.1, 0.08, 0.24).toFixed(3)), Number(footY.toFixed(3)), b.avgP],
      ];
      const mainStrokes = donor.strokes.length > 1 ? donor.strokes.slice(0, 1) : donor.strokes;
      return {
        variant: {
          ...donor,
          strokes: [...mainStrokes, leftFoot],
          aspectRatio: Number(clamp((donor.aspectRatio || 0.64) * 1.1, 0.46, 0.92).toFixed(3)),
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: donor.createdAt,
        },
        isDerivedFromUser: true,
        donorChars: [donorChar],
      };
    }
  }

  // 10. ם (final mem) from ס or מ (completes all 5 Hebrew final letters!)
  if (char === 'ם') {
    const sDonor = getLearnedVariant(dna, 'ס');
    if (sDonor) {
      const b = getStrokeBounds(sDonor.strokes);
      // Square off bottom-right slightly while preserving user's closed loop pressure & slant
      const strokes: NormalizedStroke[] = sDonor.strokes.map((st) =>
        st.map((pt): NormalizedPoint => {
          const isBottomRight = pt[0] > (b.minX + b.maxX) * 0.52 && pt[1] > (b.minY + b.maxY) * 0.56;
          return [
            isBottomRight ? Number(clamp(pt[0] + 0.04, 0.15, 0.9).toFixed(3)) : pt[0],
            isBottomRight ? Number(clamp(pt[1] + 0.02, 0.3, 0.76).toFixed(3)) : pt[1],
            pt[2],
          ];
        }),
      );
      return {
        variant: {
          ...sDonor,
          strokes,
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: sDonor.createdAt,
        },
        isDerivedFromUser: true,
        donorChars: ['ס'],
      };
    }
    const mDonor = getLearnedVariant(dna, 'מ');
    if (mDonor) {
      const b = getStrokeBounds(mDonor.strokes);
      const closeBase: NormalizedStroke = [
        [Number(clamp(b.maxX - 0.04, 0.62, 0.88).toFixed(3)), Number(clamp(b.maxY, 0.66, 0.75).toFixed(3)), b.avgP],
        [Number(clamp(b.minX + 0.04, 0.14, 0.38).toFixed(3)), Number(clamp(b.maxY, 0.66, 0.75).toFixed(3)), b.avgP],
        [Number(clamp(b.minX + 0.04, 0.14, 0.38).toFixed(3)), Number(clamp(b.minY + 0.06, 0.34, 0.48).toFixed(3)), b.avgP],
      ];
      return {
        variant: {
          ...mDonor,
          strokes: [...mDonor.strokes, closeBase],
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: mDonor.createdAt,
        },
        isDerivedFromUser: true,
        donorChars: ['מ'],
      };
    }
  }

  // 11. י <-> ו vertical upper/full stem family
  if (char === 'י') {
    const donor = getLearnedVariant(dna, 'ו');
    if (donor) {
      const b = getStrokeBounds(donor.strokes);
      const span = Math.max(0.12, b.maxY - b.minY);
      const targetSpan = 0.19;
      const scaleY = clamp(targetSpan / span, 0.32, 0.68);
      const topAnchor = 0.32;
      const strokes: NormalizedStroke[] = donor.strokes.map((st) =>
        st.map((pt): NormalizedPoint => [
          pt[0],
          Number(clamp(topAnchor + (pt[1] - b.minY) * scaleY, 0.26, 0.54).toFixed(3)),
          pt[2],
        ]),
      );
      return {
        variant: {
          ...donor,
          strokes,
          aspectRatio: Number(clamp(donor.aspectRatio || 0.24, 0.18, 0.42).toFixed(3)),
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: donor.createdAt,
        },
        isDerivedFromUser: true,
        donorChars: ['ו'],
      };
    }
  }

  if (char === 'ו') {
    const donor = getLearnedVariant(dna, 'י');
    if (donor) {
      const b = getStrokeBounds(donor.strokes);
      const span = Math.max(0.08, b.maxY - b.minY);
      const scaleY = clamp(0.4 / span, 1.35, 2.6);
      const strokes: NormalizedStroke[] = donor.strokes.map((st) =>
        st.map((pt): NormalizedPoint => [
          pt[0],
          Number(clamp(0.34 + (pt[1] - b.minY) * scaleY, 0.28, 0.75).toFixed(3)),
          pt[2],
        ]),
      );
      return {
        variant: {
          ...donor,
          strokes,
          aspectRatio: Number(clamp(donor.aspectRatio || 0.26, 0.18, 0.44).toFixed(3)),
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: donor.createdAt,
        },
        isDerivedFromUser: true,
        donorChars: ['י'],
      };
    }
  }

  // 12. ק from ר/כ arch + ו/ן descender stem
  if (char === 'ק') {
    const archChar = getLearnedVariant(dna, 'ר') ? 'ר' : getLearnedVariant(dna, 'כ') ? 'כ' : null;
    const stemChar = getLearnedVariant(dna, 'ן') ? 'ן' : getLearnedVariant(dna, 'ו') ? 'ו' : null;
    if (archChar) {
      const arch = getLearnedVariant(dna, archChar)!;
      const b = getStrokeBounds(arch.strokes);
      const shiftedArch: NormalizedStroke[] = arch.strokes.map((st) =>
        st.map((pt): NormalizedPoint => [
          Number(clamp(0.28 + pt[0] * 0.62, 0.26, 0.9).toFixed(3)),
          Number(clamp(0.34 + (pt[1] - b.minY) * 0.72, 0.32, 0.68).toFixed(3)),
          pt[2],
        ]),
      );
      const stem = stemChar ? getLearnedVariant(dna, stemChar)! : null;
      const descenderStroke: NormalizedStroke = stem
        ? stem.strokes[0].map((pt): NormalizedPoint => [
            0.24,
            Number(clamp(0.46 + ((pt[1] - 0.32) / 0.45) * 0.44, 0.44, DESCENDER_TARGET_Y).toFixed(3)),
            pt[2],
          ])
        : [
            [0.24, 0.46, b.avgP],
            [0.23, DESCENDER_TARGET_Y, b.avgP],
          ];
      return {
        variant: {
          ...arch,
          strokes: [...shiftedArch, descenderStroke],
          aspectRatio: 0.62,
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: arch.createdAt,
        },
        isDerivedFromUser: true,
        donorChars: stemChar ? [archChar, stemChar] : [archChar],
      };
    }
  }

  // 13. ג from נ or ו + subtle left foot kick
  if (char === 'ג') {
    const donorChar = getLearnedVariant(dna, 'נ') ? 'נ' : getLearnedVariant(dna, 'ו') ? 'ו' : null;
    if (donorChar) {
      const donor = getLearnedVariant(dna, donorChar)!;
      const b = getStrokeBounds(donor.strokes);
      const kick: NormalizedStroke = [
        [Number(clamp((b.minX + b.maxX) * 0.5, 0.38, 0.68).toFixed(3)), Number(clamp(b.maxY - 0.12, 0.56, 0.66).toFixed(3)), b.avgP],
        [Number(clamp(b.minX - 0.14, 0.14, 0.36).toFixed(3)), Number(clamp(b.maxY, 0.68, 0.76).toFixed(3)), b.avgP],
      ];
      return {
        variant: {
          ...donor,
          strokes: [...donor.strokes, kick],
          aspectRatio: Number(clamp((donor.aspectRatio || 0.38) * 1.18, 0.32, 0.68).toFixed(3)),
          baselineRatio: CANONICAL_BASELINE_Y,
          createdAt: donor.createdAt,
        },
        isDerivedFromUser: true,
        donorChars: [donorChar],
      };
    }
  }

  return null;
}
