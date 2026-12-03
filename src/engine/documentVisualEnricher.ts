/**
 * Deterministic & Idempotent Document-to-Personal-Handwriting Visual Enrichment Engine.
 *
 * Guarantees:
 *  1. 100% Source Fidelity: never deletes, rewrites, simplifies, or alters original text,
 *     equations, tables, or existing diagrams.
 *  2. 100% Idempotency: running enrichment repeatedly on the same blocks yields identical
 *     output with zero duplicate diagrams, highlights, or warm notes.
 *  3. Calibrated Highlight Budget: targets ~10–20% highlighted content in Balanced mode
 *     (adapting to document length) so pages look naturally human and refined — never cluttered.
 *  4. Verified-Only Scientific Diagrams: only inserts a hand-drawn template diagram when
 *     (a) the document has no existing diagram AND (b) the content unmistakably matches a
 *     verified academic concept. Unknown topics are never fabricated.
 *  5. Clear Separation of Additions: all generated tips & template diagrams carry
 *     `isGeneratedAddition: true` so users can accept, edit, or remove them in 1 click.
 */

import type {
  ConvertedDocBlock,
  DocumentVisualIntensity,
  DocumentVisualTheme,
  HandDrawnDiagramSpec,
  OrganicHighlightColor,
  PaperTone,
  SemanticCalloutKind,
  SemanticInkTone,
} from '../types';

export interface VisualEnrichmentOptions {
  theme?: DocumentVisualTheme;
  intensity?: DocumentVisualIntensity;
  lang?: 'he' | 'en';
  /** IDs of optional generated additions the user chose to remove */
  dismissedAdditionIds?: string[];
  /** IDs of optional generated additions the user explicitly accepted */
  acceptedAdditionIds?: string[];
  /** Optional user-edited text overrides for generated additions */
  editedAdditions?: Record<string, { title?: string; text?: string }>;
}

export interface DocumentVisualPalette {
  inks: Record<SemanticInkTone, string>;
  highlights: Record<
    OrganicHighlightColor,
    { fill: string; border: string; badgeBg: string; badgeText: string }
  >;
  headingUnderlinePrimary: string;
  headingUnderlineSecondary: string;
  bulletCycle: string[];
  isDarkPaper: boolean;
}

/**
 * Returns harmonious, high-legibility semantic pen ink & organic highlighter palettes
 * tailored for both Light/Cream paper and Dark paper tones across all 3 visual themes.
 */
export function resolveDocumentVisualPalette(
  theme: DocumentVisualTheme,
  paperTone: PaperTone,
): DocumentVisualPalette {
  const isDark = paperTone === 'night';

  if (theme === 'classic-ink') {
    const baseInk = isDark ? '#E8EEF5' : '#1A2B3C';
    const accentInk = isDark ? '#93C5FD' : '#1E3A5F';
    return {
      isDarkPaper: isDark,
      inks: {
        default: baseInk,
        indigo: accentInk,
        terracotta: baseInk,
        emerald: accentInk,
        plum: accentInk,
        cobalt: accentInk,
      },
      highlights: {
        amber: {
          fill: isDark ? 'rgba(251, 191, 36, 0.16)' : 'rgba(253, 224, 71, 0.34)',
          border: isDark ? 'rgba(251, 191, 36, 0.35)' : 'rgba(217, 119, 6, 0.32)',
          badgeBg: isDark ? 'rgba(251, 191, 36, 0.18)' : 'rgba(254, 243, 199, 0.9)',
          badgeText: isDark ? '#FDE68A' : '#92400E',
        },
        mint: {
          fill: isDark ? 'rgba(52, 211, 153, 0.14)' : 'rgba(167, 243, 208, 0.36)',
          border: isDark ? 'rgba(52, 211, 153, 0.32)' : 'rgba(5, 150, 105, 0.28)',
          badgeBg: isDark ? 'rgba(52, 211, 153, 0.16)' : 'rgba(209, 250, 229, 0.9)',
          badgeText: isDark ? '#A7F3D0' : '#065F46',
        },
        coral: {
          fill: isDark ? 'rgba(251, 113, 133, 0.15)' : 'rgba(254, 205, 211, 0.4)',
          border: isDark ? 'rgba(251, 113, 133, 0.32)' : 'rgba(225, 29, 72, 0.25)',
          badgeBg: isDark ? 'rgba(251, 113, 133, 0.18)' : 'rgba(255, 228, 230, 0.9)',
          badgeText: isDark ? '#FECDD3' : '#9F1239',
        },
        sky: {
          fill: isDark ? 'rgba(56, 189, 248, 0.15)' : 'rgba(186, 230, 253, 0.38)',
          border: isDark ? 'rgba(56, 189, 248, 0.32)' : 'rgba(2, 132, 199, 0.26)',
          badgeBg: isDark ? 'rgba(56, 189, 248, 0.18)' : 'rgba(224, 242, 254, 0.9)',
          badgeText: isDark ? '#BAE6FD' : '#075985',
        },
        lavender: {
          fill: isDark ? 'rgba(192, 132, 252, 0.15)' : 'rgba(233, 213, 255, 0.38)',
          border: isDark ? 'rgba(192, 132, 252, 0.32)' : 'rgba(147, 51, 234, 0.24)',
          badgeBg: isDark ? 'rgba(192, 132, 252, 0.18)' : 'rgba(243, 232, 255, 0.9)',
          badgeText: isDark ? '#E9D5FF' : '#6B21A8',
        },
      },
      headingUnderlinePrimary: isDark ? '#60A5FA' : '#1E3A5F',
      headingUnderlineSecondary: isDark ? '#94A3B8' : '#64748B',
      bulletCycle: [accentInk, accentInk, accentInk, accentInk],
    };
  }

  if (theme === 'pastel-calm') {
    return {
      isDarkPaper: isDark,
      inks: {
        default: isDark ? '#E5ECE9' : '#24343D',
        indigo: isDark ? '#A5B4FC' : '#314E6E',
        terracotta: isDark ? '#FDBA74' : '#9A5442',
        emerald: isDark ? '#6EE7B7' : '#2D6A5B',
        plum: isDark ? '#D8B4FE' : '#5E4B7A',
        cobalt: isDark ? '#7DD3FC' : '#2B5B84',
      },
      highlights: {
        amber: {
          fill: isDark ? 'rgba(252, 211, 77, 0.18)' : 'rgba(254, 240, 138, 0.56)',
          border: isDark ? 'rgba(252, 211, 77, 0.36)' : 'rgba(217, 119, 6, 0.32)',
          badgeBg: isDark ? 'rgba(252, 211, 77, 0.18)' : 'rgba(254, 249, 195, 0.92)',
          badgeText: isDark ? '#FDE68A' : '#854D0E',
        },
        mint: {
          fill: isDark ? 'rgba(110, 231, 183, 0.18)' : 'rgba(187, 247, 208, 0.54)',
          border: isDark ? 'rgba(110, 231, 183, 0.36)' : 'rgba(22, 163, 74, 0.3)',
          badgeBg: isDark ? 'rgba(110, 231, 183, 0.18)' : 'rgba(220, 252, 231, 0.92)',
          badgeText: isDark ? '#A7F3D0' : '#166534',
        },
        coral: {
          fill: isDark ? 'rgba(253, 164, 175, 0.18)' : 'rgba(254, 205, 211, 0.52)',
          border: isDark ? 'rgba(253, 164, 175, 0.36)' : 'rgba(225, 29, 72, 0.28)',
          badgeBg: isDark ? 'rgba(253, 164, 175, 0.18)' : 'rgba(255, 228, 230, 0.92)',
          badgeText: isDark ? '#FECDD3' : '#9F1239',
        },
        sky: {
          fill: isDark ? 'rgba(125, 211, 252, 0.18)' : 'rgba(186, 230, 253, 0.54)',
          border: isDark ? 'rgba(125, 211, 252, 0.36)' : 'rgba(2, 132, 199, 0.28)',
          badgeBg: isDark ? 'rgba(125, 211, 252, 0.18)' : 'rgba(224, 242, 254, 0.92)',
          badgeText: isDark ? '#BAE6FD' : '#075985',
        },
        lavender: {
          fill: isDark ? 'rgba(216, 180, 254, 0.18)' : 'rgba(233, 213, 255, 0.54)',
          border: isDark ? 'rgba(216, 180, 254, 0.36)' : 'rgba(147, 51, 234, 0.26)',
          badgeBg: isDark ? 'rgba(216, 180, 254, 0.18)' : 'rgba(243, 232, 255, 0.92)',
          badgeText: isDark ? '#E9D5FF' : '#6B21A8',
        },
      },
      headingUnderlinePrimary: isDark ? '#6EE7B7' : '#5EA896',
      headingUnderlineSecondary: isDark ? '#FDE68A' : '#E5B869',
      bulletCycle: isDark
        ? ['#6EE7B7', '#7DD3FC', '#D8B4FE', '#FDBA74']
        : ['#2D6A5B', '#2B5B84', '#5E4B7A', '#9A5442'],
    };
  }

  // Default: 'warm-editorial' — refined, warm, human multi-color notebook inks & organic highlighters
  return {
    isDarkPaper: isDark,
    inks: {
      default: isDark ? '#ECE8DF' : '#1E2D3B',
      indigo: isDark ? '#93C5FD' : '#1B3A5C',
      terracotta: isDark ? '#FDBA74' : '#9C3D28',
      emerald: isDark ? '#86EFAC' : '#165B45',
      plum: isDark ? '#E9D5FF' : '#5B346E',
      cobalt: isDark ? '#7DD3FC' : '#1D4E89',
    },
    highlights: {
      amber: {
        fill: isDark ? 'rgba(251, 191, 36, 0.22)' : 'rgba(253, 224, 71, 0.48)',
        border: isDark ? 'rgba(251, 191, 36, 0.42)' : 'rgba(217, 119, 6, 0.38)',
        badgeBg: isDark ? 'rgba(251, 191, 36, 0.2)' : 'rgba(254, 243, 199, 0.95)',
        badgeText: isDark ? '#FDE68A' : '#92400E',
      },
      mint: {
        fill: isDark ? 'rgba(52, 211, 153, 0.20)' : 'rgba(134, 239, 172, 0.42)',
        border: isDark ? 'rgba(52, 211, 153, 0.40)' : 'rgba(16, 185, 129, 0.35)',
        badgeBg: isDark ? 'rgba(52, 211, 153, 0.2)' : 'rgba(209, 250, 229, 0.95)',
        badgeText: isDark ? '#A7F3D0' : '#065F46',
      },
      coral: {
        fill: isDark ? 'rgba(251, 113, 133, 0.20)' : 'rgba(253, 164, 175, 0.42)',
        border: isDark ? 'rgba(251, 113, 133, 0.40)' : 'rgba(225, 29, 72, 0.32)',
        badgeBg: isDark ? 'rgba(251, 113, 133, 0.2)' : 'rgba(255, 228, 230, 0.95)',
        badgeText: isDark ? '#FECDD3' : '#9F1239',
      },
      sky: {
        fill: isDark ? 'rgba(56, 189, 248, 0.20)' : 'rgba(125, 211, 252, 0.42)',
        border: isDark ? 'rgba(56, 189, 248, 0.40)' : 'rgba(2, 132, 199, 0.32)',
        badgeBg: isDark ? 'rgba(56, 189, 248, 0.2)' : 'rgba(224, 242, 254, 0.95)',
        badgeText: isDark ? '#BAE6FD' : '#075985',
      },
      lavender: {
        fill: isDark ? 'rgba(192, 132, 252, 0.20)' : 'rgba(216, 180, 254, 0.42)',
        border: isDark ? 'rgba(192, 132, 252, 0.40)' : 'rgba(147, 51, 234, 0.30)',
        badgeBg: isDark ? 'rgba(192, 132, 252, 0.2)' : 'rgba(243, 232, 255, 0.95)',
        badgeText: isDark ? '#E9D5FF' : '#6B21A8',
      },
    },
    headingUnderlinePrimary: isDark ? '#FBBF24' : '#D97706',
    headingUnderlineSecondary: isDark ? '#4ADE80' : '#4D7C0F',
    bulletCycle: isDark
      ? ['#FDBA74', '#86EFAC', '#7DD3FC', '#E9D5FF']
      : ['#9C3D28', '#165B45', '#1D4E89', '#5B346E'],
  };
}

/**
 * Strips any previously generated additions so enrichment is 100% idempotent
 * and original source content is always preserved cleanly.
 */
export function stripGeneratedAdditions(blocks: ConvertedDocBlock[]): ConvertedDocBlock[] {
  return blocks
    .filter((b) => !b.isGeneratedAddition)
    .map((b) => ({ ...b }));
}

function classifySemanticRole(text: string): {
  highlightColor?: OrganicHighlightColor;
  calloutKind?: SemanticCalloutKind;
  inkTone?: SemanticInkTone;
  marginTagHe?: string;
  marginTagEn?: string;
  priority: number;
} {
  const clean = text.trim();
  if (!clean) return { priority: 0 };

  if (/(?:שים\s*לב|אזהרה|טעות\s*נפוצה|חשוב\s*לזכור|מקרה\s*קצה|warning|caution|common\s*mistake|note\s*:|important)/i.test(clean)) {
    return {
      highlightColor: 'coral',
      calloutKind: 'warning',
      inkTone: 'terracotta',
      marginTagHe: 'שים לב',
      marginTagEn: 'Watch out',
      priority: 10,
    };
  }
  if (/(?:הגדרה|מוגדר|definition|defined\s+as|מושג\s+יסוד)/i.test(clean)) {
    return {
      highlightColor: 'amber',
      calloutKind: 'definition',
      inkTone: 'indigo',
      marginTagHe: 'הגדרה',
      marginTagEn: 'Definition',
      priority: 9,
    };
  }
  if (/(?:משפט|חוק\s+סנל|חוק\s+אוהם|חוק\s+קירכהוף|טענה|הוכחה|למה|theorem|lemma|law\b|proof)/i.test(clean)) {
    return {
      highlightColor: 'lavender',
      calloutKind: 'theorem',
      inkTone: 'plum',
      marginTagHe: 'חוק / משפט',
      marginTagEn: 'Theorem',
      priority: 8,
    };
  }
  if (/(?:דוגמה|תרגיל|פתרון|לדוגמה|example|exercise|solution)/i.test(clean)) {
    return {
      highlightColor: 'sky',
      calloutKind: 'example',
      inkTone: 'cobalt',
      marginTagHe: 'דוגמה',
      marginTagEn: 'Example',
      priority: 7,
    };
  }
  if (/(?:מסקנה|לכן|נובע|תוצאה|סיכום|conclusion|therefore|result|summary)/i.test(clean)) {
    return {
      highlightColor: 'mint',
      calloutKind: 'warm-tip',
      inkTone: 'emerald',
      marginTagHe: 'מסקנה',
      marginTagEn: 'Takeaway',
      priority: 6,
    };
  }
  return { priority: 0 };
}

/**
 * Verified Scientific Diagram Templates ONLY:
 * Returns a mathematically accurate, hand-drawn diagram ONLY when the document content
 * unmistakably matches one of the verified academic concepts. Returns `null` for unknown topics.
 */
export function matchVerifiedScientificDiagram(
  fullText: string,
  lang: 'he' | 'en',
): { id: string; diagram: HandDrawnDiagramSpec; warmTipHe: string; warmTipEn: string } | null {
  const lower = fullText.toLowerCase();

  // 1. Verified Optics: Snell's Law & Refraction / Critical Angle
  if (/(?:חוק\s*סנל|שבירת\s*אור|מקדם\s*שבירה|זווית\s*קריטית|snell|refraction|critical\s*angle)/i.test(lower)) {
    return {
      id: 'gen-diagram-snell-optics',
      diagram: {
        title: lang === 'en' ? 'Snell’s Law · Light Refraction Sketch' : 'תרשים שבירת אור · חוק סנל',
        caption: 'n₁ · sin(θ₁) = n₂ · sin(θ₂)',
        aspectRatio: 'wide',
        shapes: [
          { kind: 'line', x1: 10, y1: 50, x2: 90, y2: 50, tone: 'ink' },
          { kind: 'line', x1: 50, y1: 10, x2: 50, y2: 90, dashed: true, tone: 'secondary' },
          { kind: 'arrow', x1: 22, y1: 18, x2: 50, y2: 50, tone: 'accent' },
          { kind: 'arrow', x1: 50, y1: 50, x2: 67, y2: 86, tone: 'highlight' },
        ],
        labels: [
          { text: 'n₁', x: 14, y: 38, tone: 'secondary' },
          { text: 'n₂', x: 14, y: 66, tone: 'secondary' },
          { text: 'θ₁', x: 42, y: 30, tone: 'accent' },
          { text: 'θ₂', x: 56, y: 72, tone: 'accent' },
          { text: lang === 'en' ? 'Normal' : 'אנך', x: 54, y: 14, tone: 'muted' },
        ],
      },
      warmTipHe: 'טיפ חם למבחן: במעבר לתווך צפוף יותר (n₂ > n₁) הקרן תמיד מתקרבת לאנך (θ₂ < θ₁). זווית קריטית קיימת רק במעבר מצפוף לדליל!',
      warmTipEn: 'Exam tip: entering a denser medium (n₂ > n₁) bends the ray toward the normal (θ₂ < θ₁). Critical angle only exists from denser to rarer.',
    };
  }

  // 2. Verified Electrical Engineering: RC Circuit & Time Constant τ = RC
  if (/(?:מעגל\s*rc|קבוע\s*הזמן|טעינת\s*קבל|פריקת\s*קבל|rc\s*circuit|time\s*constant|tau\s*=\s*r)/i.test(lower)) {
    return {
      id: 'gen-diagram-rc-charging',
      diagram: {
        title: lang === 'en' ? 'RC Capacitor Charging Curve V_C(t)' : 'עקומת טעינת קבל במעגל RC',
        caption: 'V_C(t) = V₀ · (1 − e^(−t/τ)),  τ = R · C',
        aspectRatio: 'wide',
        shapes: [
          { kind: 'axes', x1: 16, y1: 82, x2: 88, y2: 18, tone: 'ink' },
          { kind: 'line', x1: 16, y1: 24, x2: 86, y2: 24, dashed: true, tone: 'secondary' },
          { kind: 'curve', x1: 16, y1: 82, cx: 34, cy: 28, x2: 86, y2: 25, tone: 'accent' },
          { kind: 'line', x1: 38, y1: 82, x2: 38, y2: 45, dashed: true, tone: 'highlight' },
          { kind: 'circle', cx: 38, cy: 45, r: 2.5, tone: 'highlight' },
        ],
        labels: [
          { text: 'V₀', x: 10, y: 24, tone: 'secondary' },
          { text: '0.63 V₀', x: 46, y: 42, tone: 'accent' },
          { text: 'τ = RC', x: 38, y: 90, align: 'center', tone: 'accent' },
          { text: 't', x: 88, y: 88, tone: 'ink' },
        ],
      },
      warmTipHe: 'טיפ חם לזכירה: אחרי קבוע זמן אחד (t = τ = RC) הקבל נטען ל-63.2% מהמתח הסופי, ואחרי 5τ הוא נחשב טעון במלואו (99.3%).',
      warmTipEn: 'Memory tip: after 1 time constant (t = τ = RC) the capacitor reaches 63.2% of V₀, and by 5τ it is effectively fully charged (99.3%).',
    };
  }

  // 3. Verified Calculus: Definite Integral & Area Under Curve
  if (/(?:אינטגרל\s*מסוים|שטח\s*מתחת\s*לגרף|גבולות\s*האינטגרציה|definite\s*integral|area\s*under\s*(?:the\s*)?curve)/i.test(lower)) {
    return {
      id: 'gen-diagram-integral-area',
      diagram: {
        title: lang === 'en' ? 'Definite Integral · Area Under f(x)' : 'אינטגרל מסוים · השטח מתחת לגרף f(x)',
        caption: '∫_a^b f(x) dx = F(b) − F(a)',
        aspectRatio: 'wide',
        shapes: [
          { kind: 'axes', x1: 14, y1: 82, x2: 88, y2: 18, tone: 'ink' },
          { kind: 'curve', x1: 20, y1: 68, cx: 52, cy: 18, x2: 82, y2: 52, tone: 'accent' },
          { kind: 'line', x1: 32, y1: 82, x2: 32, y2: 48, dashed: true, tone: 'highlight' },
          { kind: 'line', x1: 68, y1: 82, x2: 68, y2: 40, dashed: true, tone: 'highlight' },
          { kind: 'rect', x1: 32, y1: 50, x2: 68, y2: 82, tone: 'secondary' },
        ],
        labels: [
          { text: 'f(x)', x: 52, y: 26, tone: 'accent' },
          { text: 'a', x: 32, y: 90, align: 'center', tone: 'secondary' },
          { text: 'b', x: 68, y: 90, align: 'center', tone: 'secondary' },
          { text: 'S = ∫ f(x)dx', x: 50, y: 66, align: 'center', tone: 'ink' },
        ],
      },
      warmTipHe: 'טיפ חם לחישוב: בדוק תמיד אם f(x) יורדת מתחת לציר x בין a ל-b — כשמחשבים שטח גאומטרי, שטח מתחת לציר נספר בערך מוחלט.',
      warmTipEn: 'Quick tip: always check if f(x) crosses below the x-axis between a and b — geometric area uses the absolute value.',
    };
  }

  // 4. Verified Calculus: Derivative & Tangent Line Slope
  if (/(?:שיפוע\s*המשיק|קצב\s*השינוי\s*הרגעי|משיק\s*לגרף|tangent\s*line|instantaneous\s*rate\s*of\s*change)/i.test(lower)) {
    return {
      id: 'gen-diagram-derivative-tangent',
      diagram: {
        title: lang === 'en' ? 'Derivative · Tangent Slope at x₀' : 'משמעות הנגזרת · שיפוע המשיק ב-x₀',
        caption: "f'(x₀) = lim_{h→0} (f(x₀+h) − f(x₀)) / h",
        aspectRatio: 'wide',
        shapes: [
          { kind: 'axes', x1: 14, y1: 82, x2: 88, y2: 18, tone: 'ink' },
          { kind: 'curve', x1: 20, y1: 76, cx: 48, cy: 64, x2: 82, y2: 20, tone: 'accent' },
          { kind: 'line', x1: 30, y1: 78, x2: 78, y2: 28, tone: 'highlight' },
          { kind: 'circle', cx: 54, cy: 53, r: 2.6, tone: 'highlight' },
        ],
        labels: [
          { text: 'f(x)', x: 78, y: 18, tone: 'accent' },
          { text: "m = f'(x₀)", x: 40, y: 40, tone: 'accent' },
          { text: 'x₀', x: 54, y: 90, align: 'center', tone: 'secondary' },
        ],
      },
      warmTipHe: 'טיפ חם להבנה: כשהנגזרת חיובית הפונקציה עולה, כשהיא שלילית היא יורדת, ונקודת קיצון פנימית מתקבלת רק כשהמשיק אופקי (f\'(x₀) = 0).',
      warmTipEn: 'Intuition tip: positive derivative means rising curve, negative means falling, and smooth local extrema occur where the tangent is horizontal.',
    };
  }

  return null;
}

/**
 * Pure, Deterministic, Idempotent Visual Enrichment Pipeline.
 * Computes semantic ink colors, calibrated organic highlights (10–20% in Balanced mode),
 * verified template diagrams (only when matched & missing), and optional warm study tips.
 */
export function enrichConvertedBlocksVisually(
  rawBlocks: ConvertedDocBlock[],
  options: VisualEnrichmentOptions = {},
): ConvertedDocBlock[] {
  const theme: DocumentVisualTheme = options.theme ?? 'warm-editorial';
  const intensity: DocumentVisualIntensity = options.intensity ?? 'balanced';
  const lang: 'he' | 'en' = options.lang ?? 'he';
  const dismissedSet = new Set(options.dismissedAdditionIds || []);
  const acceptedSet = new Set(options.acceptedAdditionIds || []);
  const editedMap = options.editedAdditions || {};

  // 1. Always start from pure source blocks (guarantees 100% idempotency & zero duplicates!)
  const sourceBlocks = stripGeneratedAdditions(rawBlocks);
  if (sourceBlocks.length === 0) return [];

  // 2. Calibrate highlight budget to document density:
  //    - minimal:  0–5% (at most 1 key highlight)
  //    - balanced: 10–20% (natural, refined student notebook!)
  //    - rich:     20–30% (expressive multi-color study sheet)
  const totalSource = sourceBlocks.length;
  const maxHighlightCount =
    intensity === 'minimal'
      ? Math.min(1, Math.floor(totalSource * 0.08))
      : intensity === 'balanced'
        ? Math.max(1, Math.min(Math.ceil(totalSource * 0.2), Math.max(2, Math.round(totalSource * 0.18))))
        : Math.max(2, Math.ceil(totalSource * 0.3));

  // Score candidate blocks for highlighting deterministically so only the highest-value lines get highlighted
  const candidates: Array<{
    idx: number;
    priority: number;
    color: OrganicHighlightColor;
    marginTag?: string;
    calloutKind?: SemanticCalloutKind;
  }> = [];

  const subheadingColorCycle: SemanticInkTone[] = ['terracotta', 'cobalt', 'emerald', 'plum'];
  let subheadingCounter = 0;

  const styledBlocks: ConvertedDocBlock[] = sourceBlocks.map((block, idx) => {
    const next: ConvertedDocBlock = {
      ...block,
      // Reset derived styling fields so theme/intensity switching is 100% pure
      inkTone: block.inkTone,
      highlightColor: undefined,
      calloutKind: block.calloutKind,
      marginTag: block.marginTag,
    };

    const blockText = [block.calloutTitle, block.text, block.formula, ...(block.items || [])]
      .filter(Boolean)
      .join(' ');
    const sem = classifySemanticRole(blockText);

    // Assign harmonious semantic ink tones (never mutating actual text/formula!)
    if (block.type === 'heading') {
      next.inkTone = 'indigo';
    } else if (block.type === 'subheading') {
      next.inkTone =
        theme === 'classic-ink'
          ? 'indigo'
          : subheadingColorCycle[subheadingCounter++ % subheadingColorCycle.length];
    } else if (block.type === 'formula') {
      next.inkTone = 'cobalt';
      candidates.push({
        idx,
        priority: 8.5,
        color: block.highlightColor || 'mint',
        marginTag: lang === 'en' ? 'Formula' : 'נוסחה',
      });
    } else if (block.type === 'callout') {
      next.calloutKind = block.calloutKind || sem.calloutKind || 'definition';
      next.inkTone = sem.inkTone || 'indigo';
      candidates.push({
        idx,
        priority: Math.max(8, sem.priority),
        color: block.highlightColor || sem.highlightColor || 'amber',
        marginTag: lang === 'en' ? sem.marginTagEn : sem.marginTagHe,
        calloutKind: next.calloutKind,
      });
    } else if (sem.priority >= 6 && sem.highlightColor) {
      candidates.push({
        idx,
        priority: sem.priority,
        color: block.highlightColor || sem.highlightColor,
        marginTag: lang === 'en' ? sem.marginTagEn : sem.marginTagHe,
      });
    } else if (block.highlightColor) {
      candidates.push({
        idx,
        priority: 7,
        color: block.highlightColor,
      });
    }

    return next;
  });

  // Apply top-priority highlights strictly within the calibrated budget
  if (maxHighlightCount > 0 && theme !== 'classic-ink') {
    candidates.sort((a, b) => b.priority - a.priority || a.idx - b.idx);
    const chosen = candidates.slice(0, maxHighlightCount);
    for (const c of chosen) {
      styledBlocks[c.idx].highlightColor = c.color;
      if (c.marginTag && !styledBlocks[c.idx].marginTag) {
        styledBlocks[c.idx].marginTag = c.marginTag;
      }
    }
  } else if (theme === 'classic-ink' && maxHighlightCount > 0 && intensity !== 'minimal') {
    // Classic Ink uses at most 1 subtle amber highlight on the highest-priority definition/formula
    candidates.sort((a, b) => b.priority - a.priority || a.idx - b.idx);
    if (candidates[0]) {
      styledBlocks[candidates[0].idx].highlightColor = 'amber';
    }
  }

  // 3. Optional Verified Template Diagram & Warm Study Tip (ONLY in Balanced / Rich modes, NEVER in Minimal)
  if (intensity === 'minimal') {
    return styledBlocks;
  }

  const hasExistingDiagram = styledBlocks.some((b) => b.type === 'diagram' && b.diagram);
  const combinedDocumentText = styledBlocks
    .map((b) => [b.calloutTitle, b.text, b.formula, ...(b.items || [])].filter(Boolean).join(' '))
    .join('\n');

  const verifiedMatch = matchVerifiedScientificDiagram(combinedDocumentText, lang);

  if (verifiedMatch && !hasExistingDiagram && !dismissedSet.has(verifiedMatch.id)) {
    const edited = editedMap[verifiedMatch.id];
    const diagramBlock: ConvertedDocBlock = {
      id: verifiedMatch.id,
      type: 'diagram',
      diagram: edited?.title
        ? { ...verifiedMatch.diagram, title: edited.title }
        : verifiedMatch.diagram,
      marginTag: lang === 'en' ? 'Verified Sketch' : 'תרשים מאומת',
      isGeneratedAddition: true,
      additionOrigin: 'verified-template-diagram',
      additionAccepted: acceptedSet.has(verifiedMatch.id),
    };
    // Place right after the first formula or heading/intro so it sits naturally in the flow
    const formulaIdx = styledBlocks.findIndex((b) => b.type === 'formula');
    const insertAt = formulaIdx >= 0 ? formulaIdx + 1 : Math.min(2, styledBlocks.length);
    styledBlocks.splice(insertAt, 0, diagramBlock);
  }

  // Optional Warm Study Tip (in Rich mode, or in Balanced mode when a verified topic tip exists)
  const warmTipId = 'gen-warm-study-tip';
  const hasWarmTipAlready = styledBlocks.some((b) => b.calloutKind === 'warm-tip');
  if (
    !hasWarmTipAlready &&
    !dismissedSet.has(warmTipId) &&
    (verifiedMatch || (intensity === 'rich' && totalSource >= 3))
  ) {
    const defaultTipText = verifiedMatch
      ? lang === 'en'
        ? verifiedMatch.warmTipEn
        : verifiedMatch.warmTipHe
      : lang === 'en'
        ? 'Study note: review the highlighted definitions and formulas aloud once — active recall locks them into long-term memory.'
        : 'טיפ חם ללמידה: עברו בקול רם פעם אחת על ההגדרות והנוסחאות הממורקרות בדף — שליפה אקטיבית מחזקת את הזיכרון פי 2 למבחן.';
    const edited = editedMap[warmTipId];
    styledBlocks.push({
      id: warmTipId,
      type: 'callout',
      calloutKind: 'warm-tip',
      calloutTitle:
        edited?.title || (lang === 'en' ? 'Warm Study Note ✦' : 'הערת למידה חמה ✦'),
      text: edited?.text || defaultTipText,
      inkTone: 'emerald',
      highlightColor: theme === 'classic-ink' ? undefined : 'amber',
      marginTag: lang === 'en' ? 'Study Tip' : 'טיפ חם',
      isGeneratedAddition: true,
      additionOrigin: 'warm-study-tip',
      additionAccepted: acceptedSet.has(warmTipId),
    });
  }

  return styledBlocks;
}
