import { translateBilingual } from '../i18n/LanguageContext';
import { segmentStrokesRTL, type HandwritingDNAStore, type RawPoint, type RawStroke } from './handwritingDNA';
import type { NormalizedPoint, NormalizedStroke } from './hebrewLetters';
import {
  verifyAndSolveMathEngine,
  type VerificationKind,
} from './inkReasoningPipeline';

export interface CleanedShape {
  id: string;
  kind: 'line' | 'arrow' | 'rect' | 'circle' | 'triangle' | 'axes';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cx: number;
  cy: number;
  r: number;
  color: string;
}

export interface LocalMathResult {
  expression: string;
  valueText: string;
  explanation: string;
  valid: boolean;
  verificationKind?: VerificationKind;
  steps?: string[];
}

/**
 * Local-first math, calculus, linear algebra, electrical engineering & physics expression evaluator.
 * Supports multi-line expressions, variable assignments (e.g. "n1=1; n2=1.5; arcsin((n1/n2)*sin(45))"),
 * simple linear/quadratic equations ("2*x + 4 = 10"), definite integrals, derivatives, 2x2 systems,
 * EE circuits, formal proof vs. numerical check distinction, and arithmetic.
 * Never injects arbitrary unassigned variable values (no hardcoded n1/n2/theta1).
 */
export function solveMathLocally(input: string): LocalMathResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { expression: input, valueText: '', explanation: '', valid: false };
  }

  const lines = trimmed
    .split(/[\n;]+/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Universal physical/mathematical constants only (no problem-specific n1/n2/theta1!)
  const vars: Record<string, number> = {
    c: 3e8,
  };

  let lastExpr = lines[lines.length - 1] ?? '';

  // Extract explicit variable definitions from preceding lines (e.g. "n1 = 1.33")
  for (let i = 0; i < lines.length - 1; i++) {
    const assignMatch = lines[i].match(/^([a-zA-Zθ₁₂ₙ][a-zA-Z0-9_₁₂]*)\s*=\s*(.+)$/);
    if (assignMatch) {
      const val = evaluatePureExpression(assignMatch[2], vars);
      if (val !== null) {
        const key = normalizeVarName(assignMatch[1]);
        vars[key] = val;
      }
    }
  }

  // Check advanced calculus, linear algebra, EE, physics, and formal proof engine first
  const advRes = verifyAndSolveMathEngine(lastExpr, vars);
  if (advRes.valid) {
    return {
      expression: advRes.expression,
      valueText: advRes.valueText,
      explanation: advRes.explanation,
      valid: true,
      verificationKind: advRes.verificationKind,
      steps: advRes.steps,
    };
  }

  // Handle "lhs = rhs" on final line: either evaluate lhs if rhs is blank/? or solve linear/quadratic x or verify equality
  const eqParts = lastExpr.split('=');
  if (eqParts.length === 2) {
    const lhs = eqParts[0].trim();
    const rhs = eqParts[1].trim();
    if (!rhs || rhs === '?') {
      lastExpr = lhs;
    } else if (/^[a-zA-Zθ₁₂ₙ][a-zA-Z0-9_₁₂]*$/.test(lhs)) {
      // Variable assignment like "theta2 = arcsin((1/1.5)*sin(45))"
      lastExpr = rhs;
    } else if (/\bx\b/i.test(lhs) && !/\bx\b/i.test(rhs)) {
      const f = (xVal: number) => {
        const l = evaluatePureExpression(lhs, { ...vars, x: xVal });
        const r = evaluatePureExpression(rhs, { ...vars, x: xVal });
        return l !== null && r !== null ? l - r : null;
      };
      const y0 = f(0);
      const y1 = f(1);
      const yNeg1 = f(-1);
      if (y0 !== null && y1 !== null && yNeg1 !== null) {
        // Detect quadratic coefficient a = (f(1) + f(-1) - 2*f(0)) / 2
        const a = (y1 + yNeg1 - 2 * y0) / 2;
        const b = (y1 - yNeg1) / 2;
        const c = y0;

        if (Math.abs(a) > 1e-6) {
          const disc = b * b - 4 * a * c;
          if (disc >= 0) {
            const r1 = (-b + Math.sqrt(disc)) / (2 * a);
            const r2 = (-b - Math.sqrt(disc)) / (2 * a);
            const fmt = (v: number) =>
              Number.isInteger(Number(v.toFixed(6))) ? String(Math.round(v)) : v.toFixed(2);
            const solText =
              Math.abs(r1 - r2) < 1e-5 ? `x = ${fmt(r1)}` : `x₁ = ${fmt(r1)}, x₂ = ${fmt(r2)}`;
            return {
              expression: lastExpr,
              valueText: solText,
              explanation: translateBilingual(
                `פתרון משוואה ריבועית מקומי (Δ = ${disc.toFixed(2)}): ${solText}`,
                `Local quadratic solution (Δ = ${disc.toFixed(2)}): ${solText}`,
              ),
              valid: true,
            };
          }
          return {
            expression: lastExpr,
            valueText: translateBilingual('אין שורשים ממשיים', 'No real roots'),
            explanation: translateBilingual(
              `הדיסקרימיננטה שלילית (Δ = ${disc.toFixed(2)} < 0) ולכן אין פתרון ממשי.`,
              `The discriminant is negative (Δ = ${disc.toFixed(2)} < 0), so there is no real solution.`,
            ),
            valid: true,
          };
        }

        if (Math.abs(y1 - y0) > 1e-9) {
          const xSol = -y0 / (y1 - y0);
          const check = f(xSol);
          if (check !== null && Math.abs(check) < 1e-4) {
            const formatted = Number.isInteger(Number(xSol.toFixed(6)))
              ? String(Math.round(xSol))
              : xSol.toFixed(2);
            return {
              expression: lastExpr,
              valueText: `x = ${formatted}`,
              explanation: translateBilingual(
                `פתרון משוואה לינארית מקומי: x = ${formatted}`,
                `Local linear solution: x = ${formatted}`,
              ),
              valid: true,
            };
          }
        }
      }
      lastExpr = lhs;
    } else {
      // Equality verification: check if lhs == rhs
      const lVal = evaluatePureExpression(lhs, vars);
      const rVal = evaluatePureExpression(rhs, vars);
      if (lVal !== null && rVal !== null) {
        const equal = Math.abs(lVal - rVal) < 0.05;
        return {
          expression: lastExpr,
          valueText: equal ? `${rVal.toFixed(2)} ✓` : `${lVal.toFixed(2)} ≠ ${rVal.toFixed(2)}`,
          explanation: equal
            ? translateBilingual(
                `המשוואה מאומתת מקומית (${lVal.toFixed(2)} = ${rVal.toFixed(2)}).`,
                `Equation verified locally (${lVal.toFixed(2)} = ${rVal.toFixed(2)}).`,
              )
            : translateBilingual(
                `צד שמאל שווה ${lVal.toFixed(2)} ואילו צד ימין שווה ${rVal.toFixed(2)}.`,
                `Left side equals ${lVal.toFixed(2)}, while right side equals ${rVal.toFixed(2)}.`,
              ),
          valid: true,
        };
      }
      lastExpr = lhs;
    }
  }

  const val = evaluatePureExpression(lastExpr, vars);
  if (val === null) {
    return { expression: input, valueText: '', explanation: '', valid: false };
  }

  const isInverseTrig = /arcsin|arccos|arctan|asin|acos|atan/i.test(lastExpr);
  const formatted =
    Math.abs(val) >= 1e5 || (Math.abs(val) > 0 && Math.abs(val) < 1e-3)
      ? val.toExponential(2)
      : Number.isInteger(Number(val.toFixed(6)))
        ? String(Math.round(val))
        : val.toFixed(2);

  return {
    expression: lastExpr,
    valueText: isInverseTrig ? `${formatted}°` : formatted,
    explanation: isInverseTrig
      ? translateBilingual(
          `חישוב מקומי מדויק במעלות: ${formatted}°`,
          `Exact local calculation (degrees): ${formatted}°`,
        )
      : translateBilingual(
          `חישוב מקומי מדויק: ${formatted}`,
          `Exact local calculation: ${formatted}`,
        ),
    valid: true,
  };
}

function normalizeVarName(name: string): string {
  return name.replace(/θ₁/g, 'theta1').replace(/n₁/g, 'n1').replace(/n₂/g, 'n2');
}

function evaluatePureExpression(expr: string, vars: Record<string, number>): number | null {
  let cleaned = expr
    .replace(/θ₁/g, 'theta1')
    .replace(/n₁/g, 'n1')
    .replace(/n₂/g, 'n2')
    .replace(/×|·/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/°/g, '')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/(\d+)\s*!/g, '__fact($1)')
    .trim();

  // Substitute known variable tokens cleanly (never clobbering function calls like C(5,2))
  for (const [k, v] of Object.entries(vars)) {
    const re = new RegExp(`\\b${k}\\b(?!\\s*\\()`, 'gi');
    cleaned = cleaned.replace(re, String(v));
  }

  try {
    const safeExpr = cleaned
      .replace(/arcsin\s*\(/gi, '__asinDeg(')
      .replace(/arccos\s*\(/gi, '__acosDeg(')
      .replace(/arctan\s*\(/gi, '__atanDeg(')
      .replace(/asin\s*\(/gi, '__asinDeg(')
      .replace(/acos\s*\(/gi, '__acosDeg(')
      .replace(/atan\s*\(/gi, '__atanDeg(')
      .replace(/sin\s*\(/gi, '__sinDeg(')
      .replace(/cos\s*\(/gi, '__cosDeg(')
      .replace(/tan\s*\(/gi, '__tanDeg(')
      .replace(/\bC\s*\(/g, '__nCr(')
      .replace(/\bnCr\s*\(/gi, '__nCr(')
      .replace(/\bnPr\s*\(/gi, '__nPr(')
      .replace(/\bP\s*\(/g, '__nPr(')
      .replace(/sqrt\s*\(/gi, '__sqrt(')
      .replace(/ln\s*\(/gi, '__ln(')
      .replace(/log\s*\(/gi, '__log10(')
      .replace(/abs\s*\(/gi, '__abs(')
      .replace(/\bpi\b/gi, String(Math.PI));

    if (!/^[0-9+\-*/^().,\sA-Za-z_]+$/.test(safeExpr)) {
      return null;
    }

    const __fact = (n: number): number => {
      if (n < 0 || n > 170 || !Number.isInteger(n)) return NaN;
      let res = 1;
      for (let i = 2; i <= n; i++) res *= i;
      return res;
    };

    const FUNCS: Record<string, (...args: number[]) => number> = {
      __sinDeg: (d) => Math.sin((d * Math.PI) / 180),
      __cosDeg: (d) => Math.cos((d * Math.PI) / 180),
      __tanDeg: (d) => Math.tan((d * Math.PI) / 180),
      __asinDeg: (v) => (Math.asin(v) * 180) / Math.PI,
      __acosDeg: (v) => (Math.acos(v) * 180) / Math.PI,
      __atanDeg: (v) => (Math.atan(v) * 180) / Math.PI,
      __sqrt: (v) => Math.sqrt(v),
      __ln: (v) => Math.log(v),
      __log10: (v) => Math.log10(v),
      __abs: (v) => Math.abs(v),
      __fact,
      __nCr: (n, k) => (k < 0 || k > n ? 0 : __fact(n) / (__fact(k) * __fact(n - k))),
      __nPr: (n, k) => (k < 0 || k > n ? 0 : __fact(n) / __fact(n - k)),
    };

    // Safe tokenizer + recursive-descent parser (no eval / no new Function)
    type Token =
      | { type: 'num'; value: number }
      | { type: 'ident'; value: string }
      | { type: 'op'; value: string };

    const tokens: Token[] = [];
    let i = 0;
    while (i < safeExpr.length) {
      const ch = safeExpr[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      if (/[0-9.]/.test(ch)) {
        let numStr = '';
        while (i < safeExpr.length && /[0-9.]/.test(safeExpr[i])) {
          numStr += safeExpr[i++];
        }
        const val = Number(numStr);
        if (!Number.isFinite(val)) return null;
        tokens.push({ type: 'num', value: val });
        continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        let ident = '';
        while (i < safeExpr.length && /[A-Za-z0-9_]/.test(safeExpr[i])) {
          ident += safeExpr[i++];
        }
        tokens.push({ type: 'ident', value: ident });
        continue;
      }
      if (ch === '*' && safeExpr[i + 1] === '*') {
        tokens.push({ type: 'op', value: '^' });
        i += 2;
        continue;
      }
      if ('+-*/^(),'.includes(ch)) {
        tokens.push({ type: 'op', value: ch });
        i++;
        continue;
      }
      return null;
    }

    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    const parseAddSub = (): number => {
      let left = parseMulDiv();
      while (peek()?.type === 'op' && (peek()!.value === '+' || peek()!.value === '-')) {
        const op = consume().value;
        const right = parseMulDiv();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    };

    const parseMulDiv = (): number => {
      let left = parsePower();
      while (peek()?.type === 'op' && (peek()!.value === '*' || peek()!.value === '/')) {
        const op = consume().value;
        const right = parsePower();
        left = op === '*' ? left * right : left / right;
      }
      return left;
    };

    const parsePower = (): number => {
      const base = parseUnary();
      if (peek()?.type === 'op' && peek()!.value === '^') {
        consume();
        const exp = parsePower(); // right-associative
        return Math.pow(base, exp);
      }
      return base;
    };

    const parseUnary = (): number => {
      if (peek()?.type === 'op' && (peek()!.value === '+' || peek()!.value === '-')) {
        const op = consume().value;
        const val = parseUnary();
        return op === '-' ? -val : val;
      }
      return parsePrimary();
    };

    const parsePrimary = (): number => {
      const tok = peek();
      if (!tok) return NaN;

      if (tok.type === 'num') {
        consume();
        return tok.value;
      }

      if (tok.type === 'ident') {
        consume();
        if (tok.value === 'e' || tok.value === 'E') return Math.E;
        const fn = FUNCS[tok.value];
        if (!fn) return NaN;
        if (peek()?.type !== 'op' || peek()!.value !== '(') return NaN;
        consume(); // '('
        const args: number[] = [];
        if (!(peek()?.type === 'op' && peek()!.value === ')')) {
          args.push(parseAddSub());
          while (peek()?.type === 'op' && peek()!.value === ',') {
            consume();
            args.push(parseAddSub());
          }
        }
        if (peek()?.type !== 'op' || peek()!.value !== ')') return NaN;
        consume(); // ')'
        return fn(...args);
      }

      if (tok.type === 'op' && tok.value === '(') {
        consume();
        const val = parseAddSub();
        if (peek()?.type !== 'op' || peek()!.value !== ')') return NaN;
        consume();
        return val;
      }

      return NaN;
    };

    const res = parseAddSub();
    if (pos !== tokens.length || typeof res !== 'number' || Number.isNaN(res) || !Number.isFinite(res)) {
      return null;
    }
    return res;
  } catch {
    return null;
  }
}

/**
 * Analyzes raw hand-drawn pointer strokes and classifies geometric shapes
 * (straight line, arrow, rectangle, circle/ellipse) for 1-click Sketch Cleanup.
 */
export function detectAndCleanShapes(
  strokes: RawStroke[],
  color = '#093626',
  strokeColors?: string[],
): { cleaned: CleanedShape[]; remaining: RawStroke[]; cleanedIndices: number[] } {
  const cleaned: CleanedShape[] = [];
  const remaining: RawStroke[] = [];
  const cleanedIndices: number[] = [];

  strokes.forEach((pts, idx) => {
    const strokeColor = strokeColors?.[idx] || color;
    if (pts.length < 4) {
      remaining.push(pts);
      return;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let pathLen = 0;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      if (i > 0) {
        pathLen += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
      }
    }

    const w = maxX - minX;
    const h = maxY - minY;
    const diag = Math.hypot(w, h);
    if (diag < 28) {
      remaining.push(pts);
      return;
    }

    const start = pts[0];
    const end = pts[pts.length - 1];
    const endDist = Math.hypot(end.x - start.x, end.y - start.y);

    // 1. Straight line / arrow check
    if (endDist > diag * 0.72 && pathLen < endDist * 1.28) {
      cleanedIndices.push(idx);
      cleaned.push({
        id: `shape-${Date.now()}-${idx}`,
        kind: pathLen > endDist * 1.09 ? 'arrow' : 'line',
        x1: start.x,
        y1: start.y,
        x2: end.x,
        y2: end.y,
        cx: (start.x + end.x) / 2,
        cy: (start.y + end.y) / 2,
        r: 0,
        color: strokeColor,
      });
      return;
    }

    // 1.5. L-shaped coordinate axes check (open stroke with two ~perpendicular legs)
    if (endDist >= diag * 0.42 && w > 34 && h > 34 && pathLen <= (w + h) * 1.45) {
      let cornerIdx = -1;
      let maxCornerDist = 0;
      const lineDx = end.x - start.x;
      const lineDy = end.y - start.y;
      const lineLen = Math.hypot(lineDx, lineDy) || 1;
      for (let i = 1; i < pts.length - 1; i++) {
        const perpDist =
          Math.abs(lineDy * pts[i].x - lineDx * pts[i].y + end.x * start.y - end.y * start.x) /
          lineLen;
        if (perpDist > maxCornerDist) {
          maxCornerDist = perpDist;
          cornerIdx = i;
        }
      }

      if (cornerIdx > 1 && cornerIdx < pts.length - 2 && maxCornerDist > diag * 0.24) {
        const corner = pts[cornerIdx];
        const leg1Len = Math.hypot(corner.x - start.x, corner.y - start.y);
        const leg2Len = Math.hypot(end.x - corner.x, end.y - corner.y);
        if (leg1Len > 24 && leg2Len > 24) {
          const v1x = (start.x - corner.x) / leg1Len;
          const v1y = (start.y - corner.y) / leg1Len;
          const v2x = (end.x - corner.x) / leg2Len;
          const v2y = (end.y - corner.y) / leg2Len;
          const dot = Math.abs(v1x * v2x + v1y * v2y);
          // Legs nearly perpendicular (dot < 0.34 -> within ~70°-110°) and path closely tracks the two legs
          if (dot < 0.34 && pathLen < (leg1Len + leg2Len) * 1.24) {
            cleanedIndices.push(idx);
            cleaned.push({
              id: `shape-${Date.now()}-${idx}`,
              kind: 'axes',
              x1: minX,
              y1: minY,
              x2: maxX,
              y2: maxY,
              cx: minX,
              cy: maxY,
              r: 0,
              color: strokeColor,
            });
            return;
          }
        }
      }
    }

    // 2. Closed loop check -> Circle vs Triangle vs Rectangle
    if (endDist < diag * 0.38 && w > 24 && h > 24) {
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const radii = pts.map((p) => Math.hypot(p.x - cx, p.y - cy));
      const avgR = radii.reduce((a, b) => a + b, 0) / radii.length;
      const variance =
        radii.reduce((acc, r) => acc + Math.abs(r - avgR), 0) / radii.length;
      const aspect = Math.min(w, h) / Math.max(w, h);

      // Compute signed polygon area via shoelace formula to distinguish triangle (~0.5 of bbox) from rect (~0.85+)
      let area2 = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        area2 += a.x * b.y - b.x * a.y;
      }
      const fillRatio = Math.abs(area2) / 2 / Math.max(1, w * h);

      cleanedIndices.push(idx);
      if (aspect > 0.65 && variance < avgR * 0.22 && fillRatio > 0.62) {
        cleaned.push({
          id: `shape-${Date.now()}-${idx}`,
          kind: 'circle',
          x1: minX,
          y1: minY,
          x2: maxX,
          y2: maxY,
          cx,
          cy,
          r: (w + h) / 4,
          color: strokeColor,
        });
      } else if (fillRatio >= 0.32 && fillRatio <= 0.63) {
        cleaned.push({
          id: `shape-${Date.now()}-${idx}`,
          kind: 'triangle',
          x1: minX,
          y1: minY,
          x2: maxX,
          y2: maxY,
          cx,
          cy,
          r: 0,
          color: strokeColor,
        });
      } else {
        cleaned.push({
          id: `shape-${Date.now()}-${idx}`,
          kind: 'rect',
          x1: minX,
          y1: minY,
          x2: maxX,
          y2: maxY,
          cx,
          cy,
          r: 0,
          color: strokeColor,
        });
      }
      return;
    }

    remaining.push(pts);
  });

  return { cleaned, remaining, cleanedIndices };
}

/**
 * Serializes all textual content of a NotebookPage (including converted PDF blocks,
 * typed/voice insertedNotes, bullets, formula, and Cornell notes) for AI context,
 * multi-page notebook search, and adaptive practice generation.
 */
export function serializePageText(
  page: {
    title?: string;
    bullets?: string[];
    formula?: string;
    afterBullets?: string[];
    insertedNotes?: string[];
    blocks?: Array<{
      calloutTitle?: string;
      text?: string;
      formula?: string;
      items?: string[];
      headers?: string[];
      rows?: string[][];
    }>;
    objects?: Array<{
      text?: string;
      formula?: string;
      caption?: string;
      tableHeaders?: string[];
      tableRows?: string[][];
      chartTitle?: string;
      fileName?: string;
    }>;
    cornellCue?: string;
    cornellSummary?: string;
    pdfExtractedText?: string;
    recognizedInkText?: string;
  },
  extraRecognizedInk?: string | null,
): string {
  const blockLines = (page.blocks || []).map((b) =>
    [
      b.calloutTitle,
      b.text,
      b.formula,
      ...(b.items || []),
      ...(b.headers || []),
      ...(b.rows || []).map((r) => r.join(' ')),
    ]
      .filter(Boolean)
      .join(' '),
  );

  const objectLines = (page.objects || []).map((o) =>
    [
      o.text,
      o.formula,
      o.caption,
      o.chartTitle,
      o.fileName,
      ...(o.tableHeaders || []),
      ...(o.tableRows || []).map((r) => r.join(' ')),
    ]
      .filter(Boolean)
      .join(' '),
  );

  return [
    page.title || '',
    page.pdfExtractedText || '',
    page.recognizedInkText || '',
    ...(page.bullets || []),
    page.formula || '',
    ...(page.afterBullets || []),
    ...(page.insertedNotes || []),
    ...blockLines,
    ...objectLines,
    page.cornellCue || '',
    page.cornellSummary || '',
    extraRecognizedInk || '',
  ]
    .map((s) => s.trim())
    .filter(Boolean)
    .join('\n');
}

interface CanonicalGlyphFeatures {
  canonicalStrokes: NormalizedStroke[];
  grid: number[];
  dirHist: number[];
  trajectory: Array<[number, number]>;
  perStrokeTraj: Array<Array<[number, number]>>;
  unitAspect: number;
  strokeCount: number;
  isVerticalLine: boolean;
  isHorizontalLine: boolean;
}

const variantFeatureCache = new WeakMap<object, CanonicalGlyphFeatures>();

/**
 * Canonicalizes any stroke cluster into a tight [0.05..0.95] x [0.05..0.95] unit frame
 * ONLY in memory during recognition matching (never mutating stored DNA variants used for generation!).
 */
function canonicalizeStrokesForRecognition(strokes: NormalizedStroke[]): CanonicalGlyphFeatures {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const s of strokes) {
    for (const [x, y] of s) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  const rawW = Math.max(1e-4, maxX - minX);
  const rawH = Math.max(1e-4, maxY - minY);
  const unitAspect = Math.max(0.06, rawW) / Math.max(0.08, rawH);

  // Detect strictly 1D strokes (vertical stems like 'ו', 'ן', '1', 'l' or flat horizontal dashes like '-')
  const isVerticalLine = strokes.length === 1 && rawW < Math.max(0.14, rawH * 0.25);
  const isHorizontalLine = strokes.length === 1 && rawH < Math.max(0.09, rawW * 0.14);

  const canonicalStrokes: NormalizedStroke[] = strokes.map((s) =>
    s.map(([x, y, p]): NormalizedPoint => {
      const nx = isVerticalLine ? 0.5 : rawW > 0.015 ? 0.05 + ((x - minX) / rawW) * 0.9 : 0.5;
      const ny = isHorizontalLine ? 0.5 : rawH > 0.015 ? 0.05 + ((y - minY) / rawH) * 0.9 : 0.5;
      return [nx, ny, p ?? 1];
    }),
  );

  return {
    canonicalStrokes,
    grid: computeGridFingerprint(canonicalStrokes, 5),
    dirHist: computeDirectionHistogram(canonicalStrokes),
    trajectory: resampleStrokeTrajectory(canonicalStrokes, 16),
    perStrokeTraj: canonicalStrokes.map((st) => resampleStrokeTrajectory([st], 10)),
    unitAspect,
    strokeCount: canonicalStrokes.length,
    isVerticalLine,
    isHorizontalLine,
  };
}

function getCachedVariantFeatures(variantStrokes: NormalizedStroke[]): CanonicalGlyphFeatures {
  const cached = variantFeatureCache.get(variantStrokes);
  if (cached) return cached;
  const computed = canonicalizeStrokesForRecognition(variantStrokes);
  variantFeatureCache.set(variantStrokes, computed);
  return computed;
}

function computeGridFingerprint(strokes: NormalizedStroke[], gridSize = 5): number[] {
  const grid = new Array(gridSize * gridSize).fill(0);
  let total = 0;
  for (const s of strokes) {
    for (const [x, y] of s) {
      const gx = Math.min(gridSize - 1, Math.max(0, Math.floor(x * gridSize)));
      const gy = Math.min(gridSize - 1, Math.max(0, Math.floor(y * gridSize)));
      grid[gy * gridSize + gx] += 1;
      total += 1;
    }
  }
  if (total === 0) return grid;
  return grid.map((v) => v / total);
}

/**
 * Computes an 8-bin directional orientation histogram (HOG-inspired stroke angles)
 * weighted by segment length so characters with similar bounding boxes (e.g. ב/כ, ד/ר, ח/ת, ו/ז)
 * are cleanly separated by their stroke directions.
 */
function computeDirectionHistogram(strokes: NormalizedStroke[]): number[] {
  const bins = new Array(8).fill(0);
  let totalLen = 0;
  for (const s of strokes) {
    for (let i = 1; i < s.length; i++) {
      const dx = s[i][0] - s[i - 1][0];
      const dy = s[i][1] - s[i - 1][1];
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      const angle = Math.atan2(dy, dx);
      const norm = ((angle + Math.PI) / (2 * Math.PI)) * 8;
      const binIdx = Math.floor(norm) % 8;
      bins[binIdx] += len;
      totalLen += len;
    }
  }
  if (totalLen === 0) return bins;
  return bins.map((v) => v / totalLen);
}

/**
 * Resamples a multi-stroke glyph into `targetCount` equidistant 2D points [x, y]
 * along its cumulative arc length for trajectory / DTW-like path comparison.
 */
function resampleStrokeTrajectory(
  strokes: NormalizedStroke[],
  targetCount = 16,
): Array<[number, number]> {
  const flat: Array<[number, number]> = [];
  for (const s of strokes) {
    for (const pt of s) {
      flat.push([pt[0], pt[1]]);
    }
  }
  if (flat.length === 0) return [];
  if (flat.length === 1) return Array.from({ length: targetCount }, () => flat[0]);

  const segLengths: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i < flat.length; i++) {
    totalLen += Math.hypot(flat[i][0] - flat[i - 1][0], flat[i][1] - flat[i - 1][1]);
    segLengths.push(totalLen);
  }

  if (totalLen < 1e-5) {
    return Array.from({ length: targetCount }, () => flat[0]);
  }

  const resampled: Array<[number, number]> = [];
  for (let k = 0; k < targetCount; k++) {
    const targetDist = (k / (targetCount - 1)) * totalLen;
    let idx = 0;
    while (idx < segLengths.length - 2 && segLengths[idx + 1] < targetDist) {
      idx++;
    }
    const d0 = segLengths[idx];
    const d1 = segLengths[idx + 1];
    const t = d1 > d0 ? (targetDist - d0) / (d1 - d0) : 0;
    const p0 = flat[idx];
    const p1 = flat[idx + 1] || p0;
    resampled.push([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]);
  }
  return resampled;
}

/**
 * Elastic Sakoe-Chiba Band Trajectory Similarity (window = +-1 point)
 * so slight pen speed / slant shifts do not penalize matching.
 */
function computeTrajectorySimilarity(
  trajA: Array<[number, number]>,
  trajB: Array<[number, number]>,
): number {
  const n = Math.min(trajA.length, trajB.length);
  if (n === 0) return 0;
  let distSum = 0;
  for (let i = 0; i < n; i++) {
    let bestD = Math.hypot(trajA[i][0] - trajB[i][0], trajA[i][1] - trajB[i][1]);
    if (i > 0) {
      const dPrev = Math.hypot(trajA[i][0] - trajB[i - 1][0], trajA[i][1] - trajB[i - 1][1]) + 0.015;
      if (dPrev < bestD) bestD = dPrev;
    }
    if (i + 1 < n) {
      const dNext = Math.hypot(trajA[i][0] - trajB[i + 1][0], trajA[i][1] - trajB[i + 1][1]) + 0.015;
      if (dNext < bestD) bestD = dNext;
    }
    distSum += bestD;
  }
  const meanDist = distSum / n;
  return Math.max(0, Math.min(1, 1 - meanDist * 1.38));
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

export function matchGlyphTopKAgainstDNA(
  candidateStrokes: NormalizedStroke[],
  store: HandwritingDNAStore,
  candidateAspectRatio?: number,
  topK = 3,
  allowedCharFilter?: (ch: string) => boolean,
): Array<{ char: string; confidence: number }> {
  if (!candidateStrokes || candidateStrokes.length === 0) return [];

  const candFeat = canonicalizeStrokesForRecognition(candidateStrokes);
  const candAspect = candidateAspectRatio ?? candFeat.unitAspect;
  const candStrokeCount = candFeat.strokeCount;

  const scored: Array<{ char: string; score: number }> = [];

  for (const [char, dna] of Object.entries(store.glyphs)) {
    if (allowedCharFilter && !allowedCharFilter(char)) continue;
    let bestForChar = -1;
    for (const variant of dna.variants) {
      if (!variant.strokes || variant.strokes.length === 0) continue;

      const varFeat = getCachedVariantFeatures(variant.strokes);
      const gridSim = cosineSimilarity(candFeat.grid, varFeat.grid);
      const dirSim = cosineSimilarity(candFeat.dirHist, varFeat.dirHist);
      let trajSim = computeTrajectorySimilarity(candFeat.trajectory, varFeat.trajectory);

      // When stroke count matches on multi-stroke letters (א, ה, ק, ת, +, =), compare stroke-by-stroke!
      if (candStrokeCount === varFeat.strokeCount && candStrokeCount >= 2) {
        let perStrokeSum = 0;
        for (let s = 0; s < candStrokeCount; s++) {
          perStrokeSum += computeTrajectorySimilarity(
            candFeat.perStrokeTraj[s],
            varFeat.perStrokeTraj[s],
          );
        }
        const perStrokeAvg = perStrokeSum / candStrokeCount;
        trajSim = trajSim * 0.3 + perStrokeAvg * 0.7;
      }

      const varAspect = variant.aspectRatio || varFeat.unitAspect;
      const aspectDiff = Math.abs(candAspect - varAspect);
      const aspectSim = Math.max(0, 1 - aspectDiff * 0.55);

      const strokeDiff = Math.abs(candStrokeCount - varFeat.strokeCount);
      const strokeCountBonus =
        strokeDiff === 0 ? 0.08 : strokeDiff === 1 ? -0.04 : -0.14;

      const lineTypeBonus =
        candFeat.isVerticalLine === varFeat.isVerticalLine &&
        candFeat.isHorizontalLine === varFeat.isHorizontalLine
          ? 0.04
          : -0.08;

      const combined =
        gridSim * 0.28 +
        dirSim * 0.24 +
        trajSim * 0.38 +
        aspectSim * 0.1 +
        strokeCountBonus +
        lineTypeBonus +
        (dna.isUserLearned ? 0.04 : 0);

      if (combined > bestForChar) {
        bestForChar = combined;
      }
    }
    if (bestForChar > -1) {
      scored.push({ char, score: bestForChar });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, topK))
    .map((item) => ({
      char: item.char,
      confidence: Math.min(99, Math.max(15, Math.round(item.score * 100))),
    }));
}

export function matchGlyphAgainstDNA(
  candidateStrokes: NormalizedStroke[],
  store: HandwritingDNAStore,
  candidateAspectRatio?: number,
): { char: string; confidence: number } | null {
  return matchGlyphTopKAgainstDNA(candidateStrokes, store, candidateAspectRatio, 1)[0] ?? null;
}

/**
 * Contextual Lexicon Decoder:
 * Combines Top-K DNA glyph candidates per character with the user's learned word bank
 * and active course vocabulary so visually similar Hebrew letters (ד/ר, ב/כ, ח/ת, ו/ז/ן) resolve
 * accurately in real time without any external cloud API.
 */
function decodeWordWithContext(
  topKPerGlyph: Array<Array<{ char: string; confidence: number }>>,
  vocabulary: Set<string>,
  caseInsensitive = false,
): { word: string; confidence: number } {
  const rawChars = topKPerGlyph.map((cands) => cands[0]?.char || '');
  const rawWord = rawChars.join('');
  const checkRaw = caseInsensitive ? rawWord.toLowerCase() : rawWord;
  const rawAvg = topKPerGlyph.length
    ? Math.round(
        topKPerGlyph.reduce((sum, cands) => sum + (cands[0]?.confidence ?? 0), 0) /
          topKPerGlyph.length,
      )
    : 0;

  if (topKPerGlyph.length < 2 || vocabulary.size === 0) {
    return { word: caseInsensitive ? checkRaw : rawWord, confidence: rawAvg };
  }

  if (vocabulary.has(checkRaw)) {
    return { word: checkRaw, confidence: Math.min(99, rawAvg + 12) };
  }

  let bestWord = caseInsensitive ? checkRaw : rawWord;
  let bestScore = rawAvg - 5;

  for (const vocabWord of vocabulary) {
    const vChars = Array.from(vocabWord);
    if (vChars.length !== topKPerGlyph.length) continue;

    let scoreSum = 0;
    let mismatches = 0;
    let rank0Hits = 0;
    const maxAllowedMismatches = vChars.length >= 6 ? 2 : 1;

    for (let i = 0; i < vChars.length; i++) {
      const targetChar = caseInsensitive ? vChars[i].toLowerCase() : vChars[i];
      const rankIdx = topKPerGlyph[i].findIndex(
        (c) => (caseInsensitive ? c.char.toLowerCase() : c.char) === targetChar,
      );
      if (rankIdx >= 0) {
        const hit = topKPerGlyph[i][rankIdx];
        // Reward top-1 / top-2 matches so words with exact rank-0 letters beat words matching only at rank 5-6
        const rankBonus = rankIdx === 0 ? 5 : rankIdx === 1 ? 2 : -rankIdx * 2;
        scoreSum += hit.confidence + rankBonus;
        if (rankIdx === 0) rank0Hits++;
      } else {
        mismatches += 1;
        if (mismatches > maxAllowedMismatches) break;
        scoreSum += Math.max(22, (topKPerGlyph[i][0]?.confidence ?? 50) - 22);
      }
    }
    if (mismatches > maxAllowedMismatches) continue;
    const avg =
      Math.round(scoreSum / vChars.length) +
      (mismatches === 0 ? 12 : mismatches === 1 ? 6 : 2) +
      Math.round((rank0Hits / vChars.length) * 6);
    if (avg > bestScore) {
      bestScore = Math.min(99, avg);
      bestWord = vocabWord;
    }
  }

  return { word: bestWord, confidence: bestScore };
}

interface RawCharCluster {
  strokes: RawStroke[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  width: number;
  height: number;
  normalizedStrokes: NormalizedStroke[];
  aspectRatio: number;
}

/**
 * Groups raw strokes in a horizontal writing line into individual character clusters,
 * merging multi-stroke characters (א, ה, ק, ת, +, =, i, j, t, m, n) when their horizontal
 * spans overlap or touch (e.g. an arch attached to a stem, a leg beneath a roof, or a dot/crossbar).
 */
function groupLineStrokesIntoCharClusters(
  lineStrokes: RawStroke[],
  direction: 'rtl' | 'ltr',
): RawCharCluster[] {
  const valid = lineStrokes.filter((s) => s.length >= 2);
  if (valid.length === 0) return [];

  const boxes = valid.map((stroke) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of stroke) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    return {
      stroke,
      minX,
      maxX,
      minY,
      maxY,
      cx: (minX + maxX) / 2,
      w: Math.max(1, maxX - minX),
      h: Math.max(1, maxY - minY),
    };
  });

  // Sort in reading direction
  boxes.sort((a, b) => (direction === 'rtl' ? b.cx - a.cx : a.cx - b.cx));

  const merged: Array<{
    strokes: RawStroke[];
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    cx: number;
  }> = [];

  for (const box of boxes) {
    const last = merged[merged.length - 1];
    if (!last) {
      merged.push({
        strokes: [box.stroke],
        minX: box.minX,
        maxX: box.maxX,
        minY: box.minY,
        maxY: box.maxY,
        cx: box.cx,
      });
      continue;
    }

    const lastW = Math.max(2, last.maxX - last.minX);
    const overlapX = Math.min(last.maxX, box.maxX) - Math.max(last.minX, box.minX);
    const maxSpanW = Math.max(lastW, box.w);
    const centerDistX = Math.abs(box.cx - last.cx);
    const combinedW = Math.max(last.maxX, box.maxX) - Math.min(last.minX, box.minX);

    // Multi-stroke letter condition: horizontal spans overlap/touch (e.g. stem + arch in 'n'/'m', roof + leg in 'ק'/'ה')
    // and combined width stays within a plausible single-glyph width (<= 34px).
    const shouldMerge =
      combinedW <= 34 &&
      (overlapX >= -2.5 || centerDistX <= Math.max(13, maxSpanW * 0.65));

    if (shouldMerge) {
      last.strokes.push(box.stroke);
      last.minX = Math.min(last.minX, box.minX);
      last.maxX = Math.max(last.maxX, box.maxX);
      last.minY = Math.min(last.minY, box.minY);
      last.maxY = Math.max(last.maxY, box.maxY);
      last.cx = (last.minX + last.maxX) / 2;
    } else {
      merged.push({
        strokes: [box.stroke],
        minX: box.minX,
        maxX: box.maxX,
        minY: box.minY,
        maxY: box.maxY,
        cx: box.cx,
      });
    }
  }

  const lineMinY = Math.min(...merged.map((m) => m.minY));
  const lineMaxY = Math.max(...merged.map((m) => m.maxY));
  const lineSpanH = Math.max(28, lineMaxY - lineMinY);

  return merged.map((m) => {
    const rawW = Math.max(0.5, m.maxX - m.minX);
    const rawH = Math.max(0.5, m.maxY - m.minY);
    const isVert = m.strokes.length === 1 && rawW < Math.max(4, rawH * 0.25);
    const isHoriz = m.strokes.length === 1 && rawH < Math.max(4, rawW * 0.25);

    const normalizedStrokes: NormalizedStroke[] = m.strokes.map((st) =>
      st.map((pt): NormalizedPoint => [
        Number((isVert ? 0.5 : 0.05 + ((pt.x - m.minX) / Math.max(2, rawW)) * 0.9).toFixed(3)),
        Number((isHoriz ? 0.5 : 0.05 + ((pt.y - m.minY) / Math.max(2, rawH)) * 0.9).toFixed(3)),
        typeof pt.p === 'number' ? pt.p : 1,
      ]),
    );
    const aspectRatio = Number(Math.max(0.18, Math.min(1.6, rawW / Math.max(18, rawH, lineSpanH * 0.65))).toFixed(3));
    return {
      strokes: m.strokes,
      minX: m.minX,
      maxX: m.maxX,
      minY: m.minY,
      maxY: m.maxY,
      cx: m.cx,
      width: Math.max(2, rawW),
      height: Math.max(2, rawH),
      normalizedStrokes,
      aspectRatio,
    };
  });
}

/**
 * Splits a sequence of character clusters along a horizontal line into word groups
 * whenever an inter-character gap or center-to-center step indicates a word space.
 */
function splitCharClustersIntoWords(
  chars: RawCharCluster[],
  direction: 'rtl' | 'ltr',
): RawCharCluster[][] {
  if (chars.length <= 1) return chars.length === 1 ? [chars] : [];

  const steps: number[] = [];
  const gaps: number[] = [];
  for (let i = 0; i < chars.length - 1; i++) {
    const curr = chars[i];
    const next = chars[i + 1];
    const step = Math.abs(curr.cx - next.cx);
    const gap =
      direction === 'rtl'
        ? curr.minX - next.maxX
        : next.minX - curr.maxX;
    steps.push(step);
    gaps.push(gap);
  }

  const sortedSteps = [...steps].sort((a, b) => a - b);
  // Use the lower quartile / median of intra-word steps so word gaps don't inflate the baseline step
  const baseStep = sortedSteps[Math.floor((sortedSteps.length - 1) * 0.35)] || 45;
  const sortedWidths = chars.map((c) => c.width).sort((a, b) => a - b);
  const medianCharW = sortedWidths[Math.floor(sortedWidths.length / 2)] || 26;

  const words: RawCharCluster[][] = [[chars[0]]];
  for (let i = 0; i < chars.length - 1; i++) {
    const isWordBoundary =
      steps[i] > Math.max(baseStep * 1.62, medianCharW * 2.8) ||
      gaps[i] > Math.max(baseStep * 1.15, 62);
    if (isWordBoundary) {
      words.push([chars[i + 1]]);
    } else {
      words[words.length - 1].push(chars[i + 1]);
    }
  }
  return words;
}

const HEBREW_CHAR_FILTER = (ch: string) => /[\u0590-\u05FF]/.test(ch);
const ENGLISH_CHAR_FILTER = (ch: string) => /[A-Za-z]/.test(ch);
const MATH_CHAR_FILTER = (ch: string) => /^[0-9+\-*/=()]/.test(ch);

function decodeMathSequence(
  ltrChars: RawCharCluster[],
  store: HandwritingDNAStore,
): { text: string; confidence: number } {
  const mathTopK = ltrChars.map((c) => {
    const cands = matchGlyphTopKAgainstDNA(
      c.normalizedStrokes,
      store,
      c.aspectRatio,
      5,
      MATH_CHAR_FILTER,
    );
    // Single-stroke flat horizontal dash is always '-' (never '=' which has 2 strokes)
    if (c.strokes.length === 1 && c.height < Math.max(8, c.width * 0.35)) {
      const minusHit = cands.find((x) => x.char === '-');
      if (minusHit) {
        return [
          { char: '-', confidence: Math.min(98, minusHit.confidence + 16) },
          ...cands.filter((x) => x.char !== '-'),
        ];
      }
    }
    return cands;
  });

  if (mathTopK.some((arr) => arr.length === 0)) {
    return { text: '', confidence: 0 };
  }

  // Decode digits and binary operator (digits at operands, operator in middle)
  const chars = mathTopK.map((cands, idx) => {
    const isInterior = idx > 0 && idx < mathTopK.length - 1;
    if (isInterior) {
      const opHit = cands.find((c) => /^[+\-*/=]$/.test(c.char));
      if (opHit && opHit.confidence >= (cands[0]?.confidence ?? 0) - 8) {
        return opHit;
      }
    }
    return cands[0];
  });

  const text = chars.map((c) => c.char).join('');
  const confidence = chars.length
    ? Math.round(chars.reduce((s, c) => s + c.confidence, 0) / chars.length)
    : 0;
  return { text, confidence };
}

/**
 * Recognizes handwritten strokes against the user's DNA, automatically checking:
 * 1. LTR mathematical expressions (solving them locally with `solveMathLocally`)
 * 2. Multi-word & single-word Hebrew/English recognition preserving spaces (`"חוק סנל"`)
 * 3. Whole-word DNA units + Top-7 glyph decoding with Hebrew & active course context vocabulary
 */
export function recognizeInkAndSolve(
  rawStrokes: RawStroke[],
  store: HandwritingDNAStore,
  contextWords: string[] = [],
  preferredDirection?: 'rtl' | 'ltr',
): { text: string; confidence: number; mathResult: LocalMathResult | null } {
  const valid = rawStrokes.filter((s) => s.length >= 2);
  if (valid.length === 0) {
    return { text: '', confidence: 0, mathResult: null };
  }

  // 1. Build bilingual contextual vocabulary from user's learned words + default bank + active course terms
  const heVocab = new Set<string>();
  const enVocab = new Set<string>();
  const addVocab = (w: string) => {
    const clean = w.trim().replace(/[.,:;!?()[\]{}"'`׳״]+/g, '');
    if (clean.length < 2) return;
    if (/[\u0590-\u05FF]/.test(clean)) heVocab.add(clean);
    else if (/[A-Za-z]/.test(clean)) enVocab.add(clean.toLowerCase());
  };
  for (const w of Object.keys(store.wordUnits || {})) addVocab(w);
  for (const cw of contextWords) {
    for (const part of cw.split(/\s+/)) addVocab(part);
  }

  // 2. Decode RTL (Hebrew) multi-word sequence
  const rtlChars = groupLineStrokesIntoCharClusters(valid, 'rtl');
  const rtlWordGroups = splitCharClustersIntoWords(rtlChars, 'rtl');
  const heWords: string[] = [];
  let heConfSum = 0;

  for (const wordGroup of rtlWordGroups) {
    const topKPerGlyph = wordGroup
      .map((c) => matchGlyphTopKAgainstDNA(c.normalizedStrokes, store, c.aspectRatio, 8, HEBREW_CHAR_FILTER))
      .filter((arr) => arr.length > 0);
    if (topKPerGlyph.length === 0) continue;
    const decoded = decodeWordWithContext(topKPerGlyph, heVocab, false);
    heWords.push(decoded.word);
    heConfSum += decoded.confidence;
  }
  const heSentence = heWords.join(' ');
  const heConfidence = heWords.length > 0 ? Math.round(heConfSum / heWords.length) : 0;

  // 3. Decode LTR (English) multi-word sequence
  const ltrChars = groupLineStrokesIntoCharClusters(valid, 'ltr');
  const ltrWordGroups = splitCharClustersIntoWords(ltrChars, 'ltr');
  const enWords: string[] = [];
  let enConfSum = 0;

  for (const wordGroup of ltrWordGroups) {
    const topKPerGlyph = wordGroup
      .map((c) => matchGlyphTopKAgainstDNA(c.normalizedStrokes, store, c.aspectRatio, 8, ENGLISH_CHAR_FILTER))
      .filter((arr) => arr.length > 0);
    if (topKPerGlyph.length === 0) continue;
    const decoded = decodeWordWithContext(topKPerGlyph, enVocab, true);
    enWords.push(decoded.word);
    enConfSum += decoded.confidence;
  }
  const enSentence = enWords.join(' ');
  const enConfidence = enWords.length > 0 ? Math.round(enConfSum / enWords.length) : 0;
  const allEnWordsInVocab =
    enWords.length > 0 && enWords.every((w) => enVocab.has(w.toLowerCase()));

  // 4. Decode Math Channel (LTR) — only when single contiguous expression (no word spaces)
  const mathDecoded =
    ltrWordGroups.length === 1
      ? decodeMathSequence(ltrChars, store)
      : { text: '', confidence: 0 };
  const mathText = mathDecoded.text;
  const mathAvgConf = mathDecoded.confidence;
  const mathCandidateValid =
    /^[0-9]+(?:\.[0-9]+)?[+\-*/=][0-9]+(?:\.[0-9]+)?$/.test(mathText) &&
    mathAvgConf >= 68;

  if (preferredDirection === 'rtl') {
    return { text: heSentence, confidence: heConfidence, mathResult: null };
  }

  if (mathCandidateValid && (!allEnWordsInVocab || mathAvgConf > enConfidence + 2)) {
    const mathTry = solveMathLocally(mathText);
    if (mathTry.valid) {
      return { text: mathText, confidence: mathAvgConf, mathResult: mathTry };
    }
  }

  if (preferredDirection === 'ltr') {
    return { text: enSentence, confidence: enConfidence, mathResult: null };
  }

  if (enConfidence > heConfidence + 4) {
    return { text: enSentence, confidence: enConfidence, mathResult: null };
  }

  return { text: heSentence, confidence: heConfidence, mathResult: null };
}

export interface HandwrittenLineRecognition {
  lineIndex: number;
  text: string;
  confidence: number;
  mathResult: LocalMathResult | null;
  intent: 'question' | 'math-calculation' | 'note';
  minY: number;
  maxY: number;
}

export function detectHandwrittenIntent(
  text: string,
  mathResult?: LocalMathResult | null,
): 'question' | 'math-calculation' | 'note' {
  const clean = text.trim();
  if (mathResult?.valid || /[0-9]\s*[+\-*/=^]\s*[0-9x]/.test(clean)) {
    return 'math-calculation';
  }
  if (
    clean.endsWith('?') ||
    /^(?:מה|איך|למה|מדוע|מתי|הסבר|פתור|בדוק|הוכח|חשב|what|how|why|explain|solve|prove|check)\b/i.test(
      clean,
    )
  ) {
    return 'question';
  }
  return 'note';
}

/**
 * Bidirectional Handwriting DNA Full-Page Reader:
 * Segments a full page of handwritten strokes into visual horizontal lines (top-to-bottom),
 * decodes each line using the student's 3-layer Handwriting DNA, expands personal abbreviations,
 * and classifies whether each line is a handwritten question, calculation, or note.
 */
export function recognizeFullPageWithDNA(
  rawStrokes: RawStroke[],
  store: HandwritingDNAStore,
  contextWords: string[] = [],
  preferredDirection?: 'rtl' | 'ltr',
  personalAbbreviations: Record<string, string> = {},
): {
  fullText: string;
  averageConfidence: number;
  lines: HandwrittenLineRecognition[];
} {
  const valid = rawStrokes.filter((s) => s.length >= 2);
  if (valid.length === 0) {
    return { fullText: '', averageConfidence: 0, lines: [] };
  }

  // Group strokes into horizontal writing lines by Y-center bands
  const strokeItems = valid.map((stroke) => {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of stroke) {
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    return { stroke, minY, maxY, cy: (minY + maxY) / 2 };
  });

  strokeItems.sort((a, b) => a.cy - b.cy);
  const lineBands: Array<{ strokes: RawStroke[]; minY: number; maxY: number; cy: number }> = [];

  for (const item of strokeItems) {
    let matchedBand = lineBands.find((b) => Math.abs(item.cy - b.cy) <= 44);
    if (matchedBand) {
      matchedBand.strokes.push(item.stroke);
      matchedBand.minY = Math.min(matchedBand.minY, item.minY);
      matchedBand.maxY = Math.max(matchedBand.maxY, item.maxY);
      matchedBand.cy = (matchedBand.minY + matchedBand.maxY) / 2;
    } else {
      lineBands.push({
        strokes: [item.stroke],
        minY: item.minY,
        maxY: item.maxY,
        cy: item.cy,
      });
    }
  }

  lineBands.sort((a, b) => a.cy - b.cy);

  const decodedLines: HandwrittenLineRecognition[] = [];
  for (let i = 0; i < lineBands.length; i++) {
    const band = lineBands[i];
    const rec = recognizeInkAndSolve(band.strokes, store, contextWords, preferredDirection);
    if (!rec.text.trim()) continue;
    let expandedText = rec.text.trim();
    for (const [abbr, full] of Object.entries(personalAbbreviations)) {
      if (abbr && full && expandedText.includes(abbr)) {
        expandedText = expandedText.split(abbr).join(full);
      }
    }
    decodedLines.push({
      lineIndex: i,
      text: expandedText,
      confidence: rec.confidence,
      mathResult: rec.mathResult,
      intent: detectHandwrittenIntent(expandedText, rec.mathResult),
      minY: band.minY,
      maxY: band.maxY,
    });
  }

  const fullText = decodedLines.map((l) => l.text).join('\n');
  const averageConfidence = decodedLines.length
    ? Math.round(decodedLines.reduce((s, l) => s + l.confidence, 0) / decodedLines.length)
    : 0;

  return {
    fullText,
    averageConfidence,
    lines: decodedLines,
  };
}

export function extractPointsBoundingBox(pts: RawPoint[]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, maxX, minY, maxY };
}

