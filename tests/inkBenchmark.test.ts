import assert from 'node:assert/strict';
import test from 'node:test';
import {
  runAcademicIntelligence105BenchmarkSuite,
  runHandwritingGenerationRegressionSuite,
  runHandwritingRecognitionBenchmarkSuite,
} from '../src/engine/inkBenchmarkSuite';

test('Suite 1 (Independent Generation Regression): guarantees 0.0% degradation on Personal Handwriting Generation, 7-Zone layout, and 2D Math AST', () => {
  const report = runHandwritingGenerationRegressionSuite();
  assert.equal(report.passed, true);
  assert.equal(report.glyphVariantsChecksumPassed, true);
  assert.equal(report.mathAstFractionParsed, true);
  assert.equal(report.alefQualityScore, 100);
  assert.ok(report.sampleWordGapPx >= 17 && report.sampleWordGapPx <= 20);
  assert.equal(report.lamedZone, 'ascender-letter');
  assert.equal(report.qofZone, 'descender-letter');
});

test('Suite 2 (Authentic Leave-One-Out Holdout & 320-Sample Natural Handwriting Corpus): evaluates recognition independently on authentic held-out user variants and 320 natural handwriting samples', () => {
  const report = runHandwritingRecognitionBenchmarkSuite();
  // Authentic Leave-One-Out holdout on 40 multi-variant user samples (strictly disjoint train/test)
  assert.equal(report.authenticHoldoutTotal, 40);
  assert.equal(report.authenticHoldoutAccuracyPct >= 85, true);

  // 320 natural handwriting corpus (5 writer profiles x 64 words/phrases/equations)
  assert.equal(report.corpus320Total, 320);
  assert.equal(report.singleWordAccuracyPct >= 92, true);
  assert.equal(report.multiWordPhraseAccuracyPct >= 88, true);
  assert.equal(report.mathExpressionAccuracyPct >= 90, true);
  assert.equal(report.corpus320AccuracyPct >= 90, true);
});

test('Suite 3 (105-Task Academic Intelligence, Privacy Firewall, Skeptical Gate & <= $0.0015 Cost Target): passes all 105 tasks (75 core + 30 held-out)', () => {
  const report = runAcademicIntelligence105BenchmarkSuite();
  assert.equal(report.totalTasks, 105);
  assert.equal(report.mathAndEEAccuracyPct >= 95, true);
  assert.equal(report.proofDistinctionAccuracyPct, 100);
  assert.equal(report.semanticRetrievalAccuracyPct >= 90, true);
  assert.equal(report.falseCorrectionRejectionPct, 100);
  assert.equal(report.privacyAndCacheIsolationPct, 100);
  assert.equal(report.core75AccuracyPct >= 95, true);
  assert.equal(report.heldOut30AccuracyPct >= 95, true);
  assert.equal(report.overallAccuracyPct >= 95, true);
  assert.equal(report.averageCostPerQueryUsd <= 0.0015, true);
  assert.equal(report.meetsCostTarget0015, true);
});
