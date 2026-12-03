export type MathNode =
  | { type: 'text'; value: string }
  | { type: 'fraction'; num: MathNode[]; den: MathNode[] }
  | { type: 'sqrt'; content: MathNode[] }
  | { type: 'script'; base: MathNode[]; sup?: MathNode[]; sub?: MathNode[] }
  | { type: 'bigop'; symbol: string; sub?: MathNode[]; sup?: MathNode[] };

const UNICODE_SUP_MAP: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', 'ⁿ': 'n', 'ᵀ': 'T',
};

const UNICODE_SUB_MAP: Record<string, string> = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
  '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  'ᵢ': 'i', 'ⱼ': 'j', 'ₙ': 'n', 'ₖ': 'k',
};

const LATEX_SYMBOL_MAP: Record<string, string> = {
  '\\alpha': 'α',
  '\\beta': 'β',
  '\\gamma': 'γ',
  '\\delta': 'δ',
  '\\epsilon': 'ε',
  '\\varepsilon': 'ε',
  '\\theta': 'θ',
  '\\lambda': 'λ',
  '\\mu': 'μ',
  '\\pi': 'π',
  '\\sigma': 'σ',
  '\\omega': 'ω',
  '\\phi': 'φ',
  '\\varphi': 'φ',
  '\\psi': 'ψ',
  '\\Delta': 'Δ',
  '\\Omega': 'Ω',
  '\\Phi': 'Φ',
  '\\Sigma': '∑',
  '\\sum': '∑',
  '\\prod': '∏',
  '\\int': '∫',
  '\\oint': '∮',
  '\\infty': '∞',
  '\\partial': '∂',
  '\\nabla': '∇',
  '\\pm': '±',
  '\\mp': '∓',
  '\\approx': '≈',
  '\\neq': '≠',
  '\\ne': '≠',
  '\\leq': '≤',
  '\\le': '≤',
  '\\geq': '≥',
  '\\ge': '≥',
  '\\times': '×',
  '\\cdot': '·',
  '\\div': '÷',
  '\\to': '→',
  '\\rightarrow': '→',
  '\\leftarrow': '←',
  '\\Rightarrow': '⇒',
  '\\Leftrightarrow': '⇔',
  '\\in': '∈',
  '\\lim': 'lim',
};

const SUP_RUN_RE = /[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿᵀ]+/g;
const SUB_RUN_RE = /[₀₁₂₃₄₅₆₇₈₉ᵢⱼₙₖ]+/g;

/**
 * Normalizes LaTeX commands (\frac{a}{b}, \sqrt{x}, \alpha, \sum, etc.) and Unicode
 * superscripts/subscripts (x², θ₁) into unified 2D AST notation.
 */
export function normalizeMathUnicode(input: string): string {
  let out = input.replace(/\$+/g, '');

  // Expand \frac{num}{den} iteratively (supports nested fractions)
  for (let pass = 0; pass < 3 && out.includes('\\frac'); pass++) {
    const idx = out.indexOf('\\frac');
    if (idx === -1) break;
    let cursor = idx + 5;
    while (cursor < out.length && out[cursor] === ' ') cursor++;
    const numGrp = readBalancedGroup(out, cursor);
    if (!numGrp) break;
    cursor = numGrp.endIdx;
    while (cursor < out.length && out[cursor] === ' ') cursor++;
    const denGrp = readBalancedGroup(out, cursor);
    if (!denGrp) break;
    out = `${out.slice(0, idx)}(${numGrp.content})/(${denGrp.content})${out.slice(denGrp.endIdx)}`;
  }

  // Expand \sqrt{...} -> √(...)
  for (let pass = 0; pass < 3 && out.includes('\\sqrt'); pass++) {
    const idx = out.indexOf('\\sqrt');
    if (idx === -1) break;
    let cursor = idx + 5;
    while (cursor < out.length && out[cursor] === ' ') cursor++;
    const grp = readBalancedGroup(out, cursor);
    if (grp) {
      out = `${out.slice(0, idx)}√(${grp.content})${out.slice(grp.endIdx)}`;
    } else {
      out = `${out.slice(0, idx)}√${out.slice(cursor)}`;
    }
  }

  // Replace LaTeX commands (longest first so \varepsilon beats \var...)
  const commands = Object.keys(LATEX_SYMBOL_MAP).sort((a, b) => b.length - a.length);
  for (const cmd of commands) {
    if (out.includes(cmd)) {
      const escaped = cmd.replace(/\\/g, '\\\\');
      out = out.replace(new RegExp(`${escaped}(?![A-Za-z])`, 'g'), LATEX_SYMBOL_MAP[cmd]);
    }
  }

  // Strip leftover formatting wrappers like \left( \right) \text{...}
  out = out.replace(/\\(left|right)\s*/g, '');

  out = out.replace(SUP_RUN_RE, (m) => {
    const mapped = Array.from(m).map((c) => UNICODE_SUP_MAP[c] || c).join('');
    return mapped.length === 1 ? `^${mapped}` : `^(${mapped})`;
  });
  out = out.replace(SUB_RUN_RE, (m) => {
    const mapped = Array.from(m).map((c) => UNICODE_SUB_MAP[c] || c).join('');
    return mapped.length === 1 ? `_${mapped}` : `_(${mapped})`;
  });
  return out;
}

/**
 * Pre-collapses spaced fractions like "3 / 7", "(a + b) / 2", or "Δy / Δx" into single tokens
 * so PersonalInkText renders them as true 2D stacked fractions instead of splitting on spaces.
 */
export function collapseSpacedFractions(input: string): string {
  let normalized = input;
  if (normalized.includes('\\frac') || normalized.includes('\\sqrt')) {
    // Collapse spaces inside \frac {a} {b} so token splitters keep them intact
    normalized = normalized.replace(/\\frac\s*\{/g, '\\frac{').replace(/\}\s*\{/g, '}{');
  }
  if (!normalized.includes('/')) return normalized;
  return normalized.replace(
    /(\([^()]{1,24}\)|[A-Za-z0-9α-ωΑ-ΩΔπθ√_^{}\\]+)\s+\/\s+(\([^()]{1,24}\)|[A-Za-z0-9α-ωΑ-ΩΔπθ√_^{}\\]+)/g,
    '$1/$2',
  );
}

/**
 * Quick check whether a token contains 2D math notation (fractions, roots, scripts, LaTeX, or big operators).
 */
export function has2DMathStructure(token: string): boolean {
  if (/[\u0590-\u05FF]/.test(token)) return false;
  if (token.includes('://')) return false;
  if (token.includes('\\frac') || token.includes('\\sqrt') || token.includes('\\sum') || token.includes('\\int') || token.includes('\\lim')) {
    return true;
  }
  if (token.includes('/') && !token.startsWith('/') && !token.endsWith('/')) return true;
  if (token.includes('√') || token.startsWith('sqrt(')) return true;
  if ((/[∫∑∏]/.test(token) || token.includes('lim_')) && (token.includes('_') || token.includes('^'))) return true;
  if (/[A-Za-z0-9α-ωΑ-ΩθπΔ)\]}](\^|_)/.test(token)) return true;
  if (SUP_RUN_RE.test(token) || SUB_RUN_RE.test(token)) {
    SUP_RUN_RE.lastIndex = 0;
    SUB_RUN_RE.lastIndex = 0;
    return true;
  }
  return false;
}

function readBalancedGroup(str: string, startIdx: number): { content: string; endIdx: number } | null {
  const open = str[startIdx];
  const close = open === '(' ? ')' : open === '{' ? '}' : open === '[' ? ']' : null;
  if (!close) return null;
  let depth = 0;
  for (let i = startIdx; i < str.length; i++) {
    if (str[i] === open) depth++;
    else if (str[i] === close) {
      depth--;
      if (depth === 0) {
        return { content: str.slice(startIdx + 1, i), endIdx: i + 1 };
      }
    }
  }
  return null;
}

function findMatchingOpenGroup(str: string, closeIdx: number): number {
  const close = str[closeIdx];
  const open = close === ')' ? '(' : close === ']' ? '[' : close === '}' ? '{' : null;
  if (!open) return -1;
  let depth = 0;
  for (let i = closeIdx; i >= 0; i--) {
    if (str[i] === close) depth++;
    else if (str[i] === open) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function stripOuterParens(s: string): string {
  const trimmed = s.trim();
  if (
    (trimmed.startsWith('(') && trimmed.endsWith(')')) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}'))
  ) {
    const grp = readBalancedGroup(trimmed, 0);
    if (grp && grp.endIdx === trimmed.length) {
      return grp.content;
    }
  }
  return trimmed;
}

function readScriptAtom(str: string, startIdx: number): { content: string; endIdx: number } {
  if (startIdx >= str.length) return { content: '', endIdx: startIdx };
  const grp = readBalancedGroup(str, startIdx);
  if (grp) return grp;
  let j = startIdx;
  while (j < str.length && /[A-Za-z0-9+\-∞→α-ωΑ-ΩθπΔ=]/.test(str[j])) {
    j++;
  }
  if (j === startIdx) return { content: str[startIdx], endIdx: startIdx + 1 };
  return { content: str.slice(startIdx, j), endIdx: j };
}

const TRIG_FN_SUFFIXES = ['arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'sin', 'cos', 'tan', 'log', 'exp', 'max', 'min', 'ln'];

/**
 * Recursive 2D Math AST parser for fractions, roots, big operators (∫, ∑, ∏, lim) with limits,
 * LaTeX notation, and superscripts/subscripts (preserving grouped bases like (a+b)^2 and sin^2).
 */
export function parseMathExpression(rawInput: string, depth = 0): MathNode[] {
  if (!rawInput || depth > 5) {
    return rawInput ? [{ type: 'text', value: rawInput }] : [];
  }
  const input = normalizeMathUnicode(rawInput.trim());
  if (!input) return [];

  // 1. Top-level fraction split (ignoring '/' inside parentheses/braces)
  if (!input.includes('://')) {
    let parenDepth = 0;
    let slashIdx = -1;
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (ch === '(' || ch === '{' || ch === '[') parenDepth++;
      else if (ch === ')' || ch === '}' || ch === ']') parenDepth = Math.max(0, parenDepth - 1);
      else if (ch === '/' && parenDepth === 0 && i > 0 && i < input.length - 1) {
        slashIdx = i;
        break;
      }
    }
    if (slashIdx > 0) {
      const left = stripOuterParens(input.slice(0, slashIdx));
      const right = stripOuterParens(input.slice(slashIdx + 1));
      if (left && right) {
        return [
          {
            type: 'fraction',
            num: parseMathExpression(left, depth + 1),
            den: parseMathExpression(right, depth + 1),
          },
        ];
      }
    }
  }

  // 2. Scan left-to-right for big operators (∫, ∑, ∏, lim), sqrt (√ / sqrt), and scripts (^ / _)
  const nodes: MathNode[] = [];
  let i = 0;
  let textBuf = '';

  const flushText = () => {
    if (textBuf) {
      nodes.push({ type: 'text', value: textBuf });
      textBuf = '';
    }
  };

  while (i < input.length) {
    const ch = input[i];

    // Square root: √(...) or √x or sqrt(...)
    if (ch === '√' || input.startsWith('sqrt(', i)) {
      flushText();
      const afterRoot = ch === '√' ? i + 1 : i + 4;
      const grp = readBalancedGroup(input, afterRoot);
      if (grp) {
        nodes.push({ type: 'sqrt', content: parseMathExpression(grp.content, depth + 1) });
        i = grp.endIdx;
        continue;
      }
      const atom = readScriptAtom(input, afterRoot);
      if (atom.content) {
        nodes.push({ type: 'sqrt', content: parseMathExpression(atom.content, depth + 1) });
        i = atom.endIdx;
        continue;
      }
    }

    // lim_(x→0) as a centered big operator!
    if (
      input.startsWith('lim', i) &&
      (i === 0 || !/[A-Za-z]/.test(input[i - 1])) &&
      (input[i + 3] === '_' || input[i + 3] === '^')
    ) {
      let j = i + 3;
      let sub: MathNode[] | undefined;
      let sup: MathNode[] | undefined;
      while (j < input.length && (input[j] === '_' || input[j] === '^')) {
        const marker = input[j];
        const atom = readScriptAtom(input, j + 1);
        if (marker === '_') sub = parseMathExpression(atom.content, depth + 1);
        else sup = parseMathExpression(atom.content, depth + 1);
        j = atom.endIdx;
      }
      flushText();
      nodes.push({ type: 'bigop', symbol: 'lim', sub, sup });
      i = j;
      continue;
    }

    // Big operator with limits: ∫_0^∞, ∑_(i=1)^n, ∏_{k=1}^m
    if (ch === '∫' || ch === '∑' || ch === '∏' || ch === '∮') {
      let j = i + 1;
      let sub: MathNode[] | undefined;
      let sup: MathNode[] | undefined;
      while (j < input.length && (input[j] === '_' || input[j] === '^')) {
        const marker = input[j];
        const atom = readScriptAtom(input, j + 1);
        if (marker === '_') sub = parseMathExpression(atom.content, depth + 1);
        else sup = parseMathExpression(atom.content, depth + 1);
        j = atom.endIdx;
      }
      if (sub || sup) {
        flushText();
        nodes.push({ type: 'bigop', symbol: ch, sub, sup });
        i = j;
        continue;
      }
    }

    // Superscript / subscript attached to preceding base atom (single char, trig fn, or balanced group)
    if ((ch === '^' || ch === '_') && (textBuf.length > 0 || nodes.length > 0)) {
      let baseNodes: MathNode[];
      if (textBuf.length > 0) {
        const lastChar = textBuf[textBuf.length - 1];
        let splitAt = textBuf.length - 1;
        if (lastChar === ')' || lastChar === ']' || lastChar === '}') {
          const openIdx = findMatchingOpenGroup(textBuf, textBuf.length - 1);
          if (openIdx >= 0) splitAt = openIdx;
        } else {
          for (const fn of TRIG_FN_SUFFIXES) {
            if (textBuf.endsWith(fn) && (textBuf.length === fn.length || !/[A-Za-z]/.test(textBuf[textBuf.length - fn.length - 1]))) {
              splitAt = textBuf.length - fn.length;
              break;
            }
          }
        }
        const prefix = textBuf.slice(0, splitAt);
        const baseStr = textBuf.slice(splitAt);
        if (prefix) nodes.push({ type: 'text', value: prefix });
        textBuf = '';
        baseNodes = [{ type: 'text', value: baseStr }];
      } else {
        baseNodes = [nodes.pop()!];
      }

      let j = i;
      let sub: MathNode[] | undefined;
      let sup: MathNode[] | undefined;
      while (j < input.length && (input[j] === '_' || input[j] === '^')) {
        const marker = input[j];
        const atom = readScriptAtom(input, j + 1);
        if (marker === '_') sub = parseMathExpression(atom.content, depth + 1);
        else sup = parseMathExpression(atom.content, depth + 1);
        j = atom.endIdx;
      }
      nodes.push({ type: 'script', base: baseNodes, sub, sup });
      i = j;
      continue;
    }

    textBuf += ch;
    i++;
  }

  flushText();
  return nodes;
}
