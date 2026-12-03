import assert from 'node:assert/strict';
import test from 'node:test';
import {
  enrichConvertedBlocksVisually,
  matchVerifiedScientificDiagram,
  resolveDocumentVisualPalette,
  stripGeneratedAdditions,
} from '../src/engine/documentVisualEnricher';
import type {
  ConvertedDocBlock,
  DocumentVisualIntensity,
  DocumentVisualTheme,
} from '../src/types';

function makeRealisticPhysicsDoc(): ConvertedDocBlock[] {
  return [
    { id: 'b1', type: 'heading', text: 'חוק סנל ושבירת אור בין שני תווכים' },
    {
      id: 'b2',
      type: 'paragraph',
      text: 'הגדרה: שבירת אור היא שינוי כיוון ההתקדמות של קרן אור בעת מעבר בין תווכים בעלי מקדמי שבירה שונים.',
    },
    {
      id: 'b3',
      type: 'paragraph',
      text: 'כאשר קרן פוגעת בזווית פגיעה ביחס לאנך, מהירות הגל משתנה בהתאם לצפיפות האופטית של התווך.',
    },
    { id: 'b4', type: 'formula', formula: 'n_1 * sin(θ_1) = n_2 * sin(θ_2)', formulaLabel: 'חוק סנל' },
    { id: 'b5', type: 'subheading', text: 'דוגמה פתורה: מעבר מאוויר לזכוכית' },
    {
      id: 'b6',
      type: 'paragraph',
      text: 'דוגמה: קרן אור פוגעת מאוויר (n_1 = 1) לזכוכית (n_2 = 1.5) בזווית של 30 מעלות.',
    },
    {
      id: 'b7',
      type: 'bullets',
      items: [
        'נציב את הנתונים בנוסחת חוק סנל.',
        'נחשב sin(30°) = 0.5 ונחלק במקדם השבירה 1.5.',
        'נקבל זווית שבירה של כ-19.5 מעלות.',
      ],
    },
    {
      id: 'b8',
      type: 'paragraph',
      text: 'שים לב: חשוב למדוד תמיד את הזוויות ביחס לאנך למשטח ולא ביחס לפני המשטח עצמו.',
    },
    {
      id: 'b9',
      type: 'paragraph',
      text: 'תופעה נוספת היא החזרה גמורה המתרחשת במעבר מתווך צפוף לתווך דליל מעל הזווית הקריטית.',
    },
    {
      id: 'b10',
      type: 'table',
      headers: ['תווך', 'מקדם שבירה n'],
      rows: [
        ['אוויר', '1.00'],
        ['מים', '1.33'],
        ['זכוכית', '1.50'],
      ],
    },
    {
      id: 'b11',
      type: 'paragraph',
      text: 'סיבים אופטיים מנצלים את עקרון ההחזרה הגמורה להעברת מידע למרחקים ארוכים במינימום אובדן אנרגיה.',
    },
    {
      id: 'b12',
      type: 'paragraph',
      text: 'לסיכום, הבנת הקשר בין מקדם השבירה לזווית מאפשרת לתכנן עדשות ומערכות אופטיות מדויקות.',
    },
  ];
}

test('Document Visual Enricher: 100% deterministic & idempotent on repeated runs', () => {
  const raw = makeRealisticPhysicsDoc();
  const opts = {
    theme: 'warm-editorial' as DocumentVisualTheme,
    intensity: 'balanced' as DocumentVisualIntensity,
    lang: 'he' as const,
  };

  const pass1 = enrichConvertedBlocksVisually(raw, opts);
  const pass2 = enrichConvertedBlocksVisually(pass1, opts);
  const pass3 = enrichConvertedBlocksVisually(pass2, opts);

  assert.deepEqual(pass2, pass1);
  assert.deepEqual(pass3, pass1);
  assert.equal(stripGeneratedAdditions(pass1).length, raw.length);
});

test('Document Visual Enricher: preserves 100% source content fidelity across all 3 themes & 3 intensities', () => {
  const raw = makeRealisticPhysicsDoc();
  const themes: DocumentVisualTheme[] = ['warm-editorial', 'pastel-calm', 'classic-ink'];
  const intensities: DocumentVisualIntensity[] = ['minimal', 'balanced', 'rich'];

  for (const theme of themes) {
    for (const intensity of intensities) {
      const enriched = enrichConvertedBlocksVisually(raw, { theme, intensity, lang: 'he' });
      const sourceOnly = enriched.filter((b) => !b.isGeneratedAddition);
      assert.equal(sourceOnly.length, raw.length, `Source count changed for ${theme}/${intensity}`);

      raw.forEach((orig, idx) => {
        const after = sourceOnly[idx];
        assert.equal(after.id, orig.id);
        assert.equal(after.type, orig.type);
        assert.equal(after.text, orig.text);
        assert.equal(after.formula, orig.formula);
        assert.deepEqual(after.items, orig.items);
        assert.deepEqual(after.headers, orig.headers);
        assert.deepEqual(after.rows, orig.rows);
      });
    }
  }
});

test('Document Visual Enricher: calibrated 10-20% highlight ratio in Balanced mode and restraint in Minimal mode', () => {
  const raw = makeRealisticPhysicsDoc(); // 12 source blocks

  const balanced = enrichConvertedBlocksVisually(raw, {
    theme: 'warm-editorial',
    intensity: 'balanced',
    lang: 'he',
  });
  const balancedSource = balanced.filter((b) => !b.isGeneratedAddition);
  const balancedHighlighted = balancedSource.filter((b) => Boolean(b.highlightColor));
  const balancedRatio = balancedHighlighted.length / balancedSource.length;
  assert.ok(
    balancedRatio >= 0.08 && balancedRatio <= 0.25,
    `Expected ~10-20% highlights in balanced mode, got ${(balancedRatio * 100).toFixed(1)}% (${balancedHighlighted.length}/${balancedSource.length})`,
  );

  const minimal = enrichConvertedBlocksVisually(raw, {
    theme: 'warm-editorial',
    intensity: 'minimal',
    lang: 'he',
  });
  const minimalAdditions = minimal.filter((b) => b.isGeneratedAddition);
  const minimalHighlighted = minimal.filter(
    (b) => !b.isGeneratedAddition && Boolean(b.highlightColor),
  );
  assert.equal(minimalAdditions.length, 0, 'Minimal mode must not insert generated additions');
  assert.ok(minimalHighlighted.length <= 1, 'Minimal mode should highlight at most 1 block');
});

test('Document Visual Enricher: verified-only scientific diagrams (never invents diagrams for unsupported topics, preserves existing diagrams)', () => {
  // 1. Supported topic (Snell's law) with no existing diagram -> adds verified template diagram
  const snellResult = enrichConvertedBlocksVisually(makeRealisticPhysicsDoc(), {
    theme: 'warm-editorial',
    intensity: 'balanced',
    lang: 'he',
  });
  const addedDiagrams = snellResult.filter((b) => b.type === 'diagram' && b.isGeneratedAddition);
  assert.equal(addedDiagrams.length, 1);
  assert.equal(addedDiagrams[0].additionOrigin, 'verified-template-diagram');

  // 2. Unsupported topic (medieval history) -> ZERO fabricated diagrams
  const historyDoc: ConvertedDocBlock[] = [
    { id: 'h1', type: 'heading', text: 'היסטוריה של ימי הביניים באירופה' },
    {
      id: 'h2',
      type: 'paragraph',
      text: 'השיטה הפיאודלית עיצבה את המבנה החברתי והכלכלי באירופה בין המאה התשיעית למאה החמש עשרה.',
    },
    {
      id: 'h3',
      type: 'paragraph',
      text: 'הגדרה: ווסאל היה אציל שהתחייב לנאמנות צבאית בתמורה לנחלת קרקע.',
    },
  ];
  assert.equal(matchVerifiedScientificDiagram('Medieval European feudalism history', 'en'), null);
  const historyEnriched = enrichConvertedBlocksVisually(historyDoc, {
    theme: 'warm-editorial',
    intensity: 'rich',
    lang: 'he',
  });
  const historyDiagrams = historyEnriched.filter((b) => b.type === 'diagram');
  assert.equal(historyDiagrams.length, 0, 'Must never fabricate a diagram for unsupported topics');

  // 3. Document that already has an existing diagram -> preserves it and adds ZERO template diagrams
  const existingDiagram: ConvertedDocBlock = {
    id: 'orig-diag',
    type: 'diagram',
    diagram: {
      title: 'Original Author Diagram',
      aspectRatio: 'wide',
      shapes: [{ kind: 'line', x1: 10, y1: 50, x2: 90, y2: 50, tone: 'ink' }],
      labels: [{ text: 'Axis', x: 50, y: 45, tone: 'secondary' }],
    },
  };
  const docWithDiagram = [...makeRealisticPhysicsDoc(), existingDiagram];
  const enrichedWithExisting = enrichConvertedBlocksVisually(docWithDiagram, {
    theme: 'warm-editorial',
    intensity: 'rich',
    lang: 'he',
  });
  const allDiagrams = enrichedWithExisting.filter((b) => b.type === 'diagram');
  assert.equal(allDiagrams.length, 1);
  assert.equal(allDiagrams[0].id, 'orig-diag');
  assert.equal(allDiagrams[0].isGeneratedAddition, undefined);
});

test('Document Visual Enricher: user Accept, Edit, and Dismiss controls work cleanly on generated additions', () => {
  const raw = makeRealisticPhysicsDoc();
  const base = enrichConvertedBlocksVisually(raw, {
    theme: 'warm-editorial',
    intensity: 'rich',
    lang: 'he',
  });
  const additions = base.filter((b) => b.isGeneratedAddition);
  assert.ok(additions.length >= 2, 'Rich mode on Snell doc should produce template diagram + warm tip');

  const diagramId = additions.find((b) => b.type === 'diagram')!.id;
  const tipId = additions.find((b) => b.type === 'callout')!.id;

  const customized = enrichConvertedBlocksVisually(raw, {
    theme: 'warm-editorial',
    intensity: 'rich',
    lang: 'he',
    dismissedAdditionIds: [diagramId],
    acceptedAdditionIds: [tipId],
    editedAdditions: {
      [tipId]: {
        title: 'הערה אישית שלי למבחן',
        text: 'לזכור לבדוק אם הזווית מדודה מהאנך!',
      },
    },
  });

  assert.equal(customized.some((b) => b.id === diagramId), false, 'Dismissed addition must be removed');
  const editedTip = customized.find((b) => b.id === tipId);
  assert.ok(editedTip, 'Accepted/edited addition must remain');
  assert.equal(editedTip.additionAccepted, true);
  assert.equal(editedTip.calloutTitle, 'הערה אישית שלי למבחן');
  assert.equal(editedTip.text, 'לזכור לבדוק אם הזווית מדודה מהאנך!');
});

test('Document Visual Enricher: Light & Dark paper palettes remain distinct and legible across all 3 themes', () => {
  const themes: DocumentVisualTheme[] = ['warm-editorial', 'pastel-calm', 'classic-ink'];
  for (const theme of themes) {
    const light = resolveDocumentVisualPalette(theme, 'cream');
    const dark = resolveDocumentVisualPalette(theme, 'night');
    assert.notEqual(light.inks.default, dark.inks.default, `Dark body ink must differ from light for ${theme}`);
    assert.notEqual(
      light.inks.indigo,
      dark.inks.indigo,
      `Dark heading ink must differ from light for ${theme}`,
    );
    assert.notEqual(
      light.highlights.amber.fill,
      dark.highlights.amber.fill,
      `Dark amber highlight must adapt for ${theme}`,
    );
  }
});
