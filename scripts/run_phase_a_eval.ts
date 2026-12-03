#!/usr/bin/env tsx
/**
 * Phase A — Cloud-Agnostic CLI Runner for INK-LM Foundation Model Comparison
 *
 * Runs at $0.00 using either:
 *   1. Free OpenRouter API key:  OPENROUTER_API_KEY=sk-or-... npm run eval:phase-a
 *   2. Free Groq API key:        GROQ_API_KEY=gsk_... npm run eval:phase-a
 *   3. Local Ollama ($0, no key): OLLAMA_BASE_URL=http://localhost:11434/v1 OLLAMA_MODELS=qwen3:14b,gemma3:12b npm run eval:phase-a
 *   4. Self-hosted vLLM:         INK_LM_BASE_URL=http://host:8000/v1 npm run eval:phase-a
 *
 * Optional: EVAL_MAX_TASKS=30 (default 30 for fast free-tier comparison; set 200 for full benchmark).
 */

import dotenv from 'dotenv';
import {
  INK_LM_FOUNDATION_CANDIDATES,
  evaluateOpenAiCompatibleCandidate,
  runTier0DeterministicBaselineOn200Suite,
  type InkLmCandidateEvalReport,
  type InkLmFoundationCandidate,
} from '../src/engine/inkLmEvalHarness';

dotenv.config();

interface EvalTarget {
  candidate: InkLmFoundationCandidate;
  baseUrl: string;
  apiKey?: string;
  modelOverride: string;
}

function buildTargetsFromEnv(): EvalTarget[] {
  const targets: EvalTarget[] = [];

  if (process.env.OPENROUTER_API_KEY) {
    const orMap: Record<string, string> = {
      'Qwen/Qwen3-14B': 'qwen/qwen3-14b:free',
      'google/gemma-3-12b-it': 'google/gemma-3-12b-it:free',
      'deepseek-ai/DeepSeek-R1-Distill-Qwen-14B': 'deepseek/deepseek-r1-0528:free',
      'meta-llama/Llama-3.3-70B-Instruct': 'meta-llama/llama-3.3-70b-instruct:free',
      'mistralai/Mistral-Small-3.1-24B-Instruct-2503':
        'mistralai/mistral-small-3.1-24b-instruct:free',
    };
    for (const c of INK_LM_FOUNDATION_CANDIDATES) {
      const mapped = orMap[c.id];
      if (!mapped) continue;
      targets.push({
        candidate: c,
        baseUrl: 'https://openrouter.ai/api/v1',
        apiKey: process.env.OPENROUTER_API_KEY,
        modelOverride: mapped,
      });
    }
  }

  if (process.env.GROQ_API_KEY) {
    const groqMap: Record<string, string> = {
      'Qwen/Qwen3-14B': 'qwen/qwen3-32b',
      'meta-llama/Llama-3.3-70B-Instruct': 'llama-3.3-70b-versatile',
    };
    for (const c of INK_LM_FOUNDATION_CANDIDATES) {
      const mapped = groqMap[c.id];
      if (!mapped) continue;
      targets.push({
        candidate: c,
        baseUrl: 'https://api.groq.com/openai/v1',
        apiKey: process.env.GROQ_API_KEY,
        modelOverride: mapped,
      });
    }
  }

  if (process.env.OLLAMA_BASE_URL) {
    const models = (process.env.OLLAMA_MODELS || 'qwen3:14b,gemma3:12b')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const model of models) {
      const matchedCandidate =
        INK_LM_FOUNDATION_CANDIDATES.find((c) => model.toLowerCase().includes(c.family)) ||
        INK_LM_FOUNDATION_CANDIDATES[0];
      targets.push({
        candidate: {
          ...matchedCandidate,
          id: `ollama/${model}`,
          displayName: `Ollama Local · ${model}`,
          estServerlessInputUsdPer1M: 0,
          estServerlessOutputUsdPer1M: 0,
        },
        baseUrl: process.env.OLLAMA_BASE_URL,
        modelOverride: model,
      });
    }
  }

  if (process.env.INK_LM_BASE_URL) {
    const model = process.env.INK_LM_MODEL || 'Qwen/Qwen3-14B';
    targets.push({
      candidate: INK_LM_FOUNDATION_CANDIDATES[0],
      baseUrl: process.env.INK_LM_BASE_URL,
      apiKey: process.env.INK_LM_API_KEY,
      modelOverride: model,
    });
  }

  return targets;
}

function printLeaderboard(reports: InkLmCandidateEvalReport[]) {
  console.log('\n| Candidate Model | Overall | Math/STEM | Proof | Skeptical | Hebrew Clean | JSON | Avg Latency | Est. Cost/Q | Gate |');
  console.log('| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |');
  for (const r of reports) {
    console.log(
      `| ${r.displayName} | ${r.overallAccuracyPct}% (${r.passedTasks}/${r.totalTasks}) | ${r.byCategoryPct['math-stem']}% | ${r.byCategoryPct['proof-vs-numeric']}% | ${r.byCategoryPct['error-skeptical-gate']}% | ${r.hebrewFluencyPct}% | ${r.jsonCompliancePct}% | ${r.avgLatencyMs}ms | $${r.estWeightedCostPerQueryUsd} | ${r.meetsCommercialViabilityGate ? 'PASS' : 'FAIL'} |`,
    );
  }
  console.log('');
}

async function main() {
  const maxTasks = Math.max(1, Math.min(200, Number(process.env.EVAL_MAX_TASKS || 30)));
  const reports: InkLmCandidateEvalReport[] = [];

  // Always run the $0.00 Tier 0 Deterministic Baseline first
  const tier0 = runTier0DeterministicBaselineOn200Suite();
  reports.push(tier0);

  const targets = buildTargetsFromEnv();
  if (targets.length === 0) {
    console.log('No external API keys or local Ollama URL detected — showing $0.00 Tier 0 Baseline only.');
    console.log('To benchmark live open-weight models for $0, set one of:');
    console.log('  OPENROUTER_API_KEY=sk-or-... npm run eval:phase-a');
    console.log('  GROQ_API_KEY=gsk_... npm run eval:phase-a');
    console.log('  OLLAMA_BASE_URL=http://localhost:11434/v1 OLLAMA_MODELS=qwen3:14b,gemma3:12b npm run eval:phase-a');
    printLeaderboard(reports);
    return;
  }

  console.log(`Running Phase A comparison on ${targets.length} candidate(s) (${maxTasks} tasks each)...`);
  for (const t of targets) {
    console.log(`-> Evaluating ${t.candidate.displayName} (${t.modelOverride})...`);
    const rep = await evaluateOpenAiCompatibleCandidate({
      candidate: t.candidate,
      baseUrl: t.baseUrl,
      apiKey: t.apiKey,
      modelOverride: t.modelOverride,
      maxTasks,
    });
    reports.push(rep);
  }

  printLeaderboard(reports);
}

void main();
