/**
 * Privacy-Safe Client Crash & Error Monitor
 *
 * - Captures React ErrorBoundary failures, uncaught window errors, and unhandled promise rejections.
 * - Redacts personal identifiers (emails, phone numbers, IDs) BEFORE leaving the browser.
 * - Deduplicates and rate-limits outgoing reports (max 5 unique reports / 60s) so render loops
 *   can never flood the server.
 * - Zero UI clutter: silent fire-and-forget POST to /api/telemetry/client-error.
 */

import { redactPersonalIdentifiers } from './inkReasoningPipeline';

export const APP_VERSION =
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_APP_VERSION || '1.0.0';

export interface SanitizedClientErrorReport {
  source:
    | 'error-boundary'
    | 'window-error'
    | 'unhandled-rejection'
    | 'manual'
    | 'ai-parse-failure'
    | 'sync-failure';
  appVersion: string;
  message: string;
  stack?: string;
  route: string;
  timestamp: string;
}

const MAX_REPORTS_PER_WINDOW = 5;
const REPORT_WINDOW_MS = 60_000;

const sentFingerprints = new Map<string, number>();
let recentWindowTimestamps: number[] = [];
let globalMonitorInstalled = false;
const reliabilityCounters = {
  aiParseFailures: 0,
  syncFailures: 0,
};

export function getReliabilityMetricsSnapshot(): {
  appVersion: string;
  aiParseFailures: number;
  syncFailures: number;
} {
  return {
    appVersion: APP_VERSION,
    ...reliabilityCounters,
  };
}

export function buildSanitizedClientErrorReport(params: {
  source: SanitizedClientErrorReport['source'];
  error: unknown;
  route?: string;
  nowMs?: number;
  appVersion?: string;
}): SanitizedClientErrorReport {
  const rawMessage =
    params.error instanceof Error
      ? params.error.message
      : typeof params.error === 'string'
        ? params.error
        : 'Unknown client error';
  const rawStack = params.error instanceof Error ? params.error.stack || '' : '';

  const safeMessage = redactPersonalIdentifiers(rawMessage).trim().slice(0, 480) || 'Client error';
  const safeStack = rawStack
    ? redactPersonalIdentifiers(rawStack).trim().slice(0, 1400)
    : undefined;
  const safeRoute = (
    params.route ??
    (typeof window !== 'undefined' ? window.location.pathname : '/')
  )
    .trim()
    .slice(0, 120);

  return {
    source: params.source,
    appVersion: (params.appVersion || APP_VERSION).trim().slice(0, 40),
    message: safeMessage,
    ...(safeStack ? { stack: safeStack } : {}),
    route: safeRoute || '/',
    timestamp: new Date(params.nowMs ?? Date.now()).toISOString(),
  };
}

export function shouldSendClientErrorReport(
  report: SanitizedClientErrorReport,
  nowMs: number = Date.now(),
): boolean {
  // Ignore noisy Vite HMR / ResizeObserver browser internals
  if (/ResizeObserver loop|WebSocket|HMR/i.test(report.message)) {
    return false;
  }

  recentWindowTimestamps = recentWindowTimestamps.filter(
    (ts) => nowMs - ts < REPORT_WINDOW_MS,
  );
  if (recentWindowTimestamps.length >= MAX_REPORTS_PER_WINDOW) {
    return false;
  }

  const fingerprint = `${report.source}|${report.message.slice(0, 160)}`;
  const lastSentAt = sentFingerprints.get(fingerprint);
  if (lastSentAt !== undefined && nowMs - lastSentAt < REPORT_WINDOW_MS) {
    return false;
  }

  sentFingerprints.set(fingerprint, nowMs);
  recentWindowTimestamps.push(nowMs);
  if (sentFingerprints.size > 100) {
    const oldestKey = sentFingerprints.keys().next().value;
    if (oldestKey) sentFingerprints.delete(oldestKey);
  }
  return true;
}

export function resetClientErrorMonitorState(): void {
  sentFingerprints.clear();
  recentWindowTimestamps = [];
  reliabilityCounters.aiParseFailures = 0;
  reliabilityCounters.syncFailures = 0;
}

export function reportReliabilityMetric(
  kind: 'ai-parse-failure' | 'sync-failure',
  detail: string,
): void {
  if (kind === 'ai-parse-failure') {
    reliabilityCounters.aiParseFailures += 1;
  } else if (kind === 'sync-failure') {
    reliabilityCounters.syncFailures += 1;
  }
  reportClientError(kind, detail);
}

export function reportClientError(
  source: SanitizedClientErrorReport['source'],
  error: unknown,
): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  try {
    const report = buildSanitizedClientErrorReport({ source, error });
    if (!shouldSendClientErrorReport(report)) return;
    void fetch('/api/telemetry/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
      keepalive: true,
    }).catch(() => {
      // Never cascade error reporting failures into the UI
    });
  } catch {
    // Ignore monitoring errors
  }
}

export function installGlobalErrorMonitor(): void {
  if (globalMonitorInstalled || typeof window === 'undefined') return;
  globalMonitorInstalled = true;

  window.addEventListener('error', (event) => {
    reportClientError('window-error', event.error || event.message);
  });

  window.addEventListener('unhandledrejection', (event) => {
    reportClientError('unhandled-rejection', event.reason);
  });
}
