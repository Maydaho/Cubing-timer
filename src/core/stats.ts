import { DecimalPrecision, Penalty, PuzzleEvent, SolveRecord } from '../types/app';

export const SOLVES_STORAGE_KEY = 'octatimer.solves.v1';

export type AvgResult = number | 'dnf' | null;

export interface SessionStats {
  count: number;
  validCount: number;
  dnfCount: number;
  best: number | null;
  bestSolveId: string | null;
  bestAo5: AvgResult;
  bestAo12: AvgResult;
  currentAo5: AvgResult;
  currentAo12: AvgResult;
  mean: number | null;
  stdDev: number | null;
}

export interface ProgressionPoint {
  index: number; // 1-based solve index oldest -> newest
  id: string;
  singleMs: number | null; // null = DNF
  penalty: Penalty;
  rawMs: number;
  ao5: AvgResult;
  ao12: AvgResult;
  isPb: boolean;
  scramble: string;
  timestamp: number;
}

export interface DistributionBucket {
  label: string;
  minMs: number;
  maxMs: number;
  count: number;
}

export function effectiveMs(solve: Pick<SolveRecord, 'rawMs' | 'penalty'>): number | null {
  if (solve.penalty === 'dnf') return null;
  return solve.penalty === '+2' ? solve.rawMs + 2000 : solve.rawMs;
}

export function formatTime(
  ms: number | null | undefined,
  decimals: 1 | DecimalPrecision = 2,
  penalty: Penalty = 'ok',
): string {
  if (penalty === 'dnf' || ms === null || ms === undefined || !Number.isFinite(ms)) {
    return ms === undefined || (ms === null && penalty !== 'dnf') ? '—' : 'DNF';
  }

  const safeMs = Math.max(0, ms);
  const factor = Math.pow(10, decimals);
  const rounded = Math.round((safeMs / 1000) * factor);
  const totalSec = Math.floor(rounded / factor);
  const frac = String(rounded % factor).padStart(decimals, '0');

  const suffix = penalty === '+2' ? '+' : '';
  if (totalSec >= 60) {
    const mins = Math.floor(totalSec / 60);
    const secs = String(totalSec % 60).padStart(2, '0');
    return `${mins}:${secs}.${frac}${suffix}`;
  }

  return `${totalSec}.${frac}${suffix}`;
}

export function formatAvg(result: AvgResult, decimals: DecimalPrecision = 2): string {
  if (result === null) return '—';
  if (result === 'dnf') return 'DNF';
  return formatTime(result, decimals, 'ok');
}

export function computeWcaAverage(slice: ReadonlyArray<SolveRecord>): AvgResult {
  const n = slice.length;
  if (n < 3) return null;
  const trim = Math.ceil(n * 0.05);
  const values = slice.map((s) => effectiveMs(s));
  const dnfCount = values.filter((v) => v === null).length;

  // More DNFs than can be trimmed from the top -> DNF average
  if (dnfCount > trim) return 'dnf';

  // Sort numerically with DNF (null) as +Infinity
  const sorted = values
    .map((v) => (v === null ? Infinity : v))
    .sort((a, b) => a - b);

  const kept = sorted.slice(trim, n - trim);
  if (kept.length === 0 || kept.some((v) => !Number.isFinite(v))) return 'dnf';

  return kept.reduce((acc, v) => acc + v, 0) / kept.length;
}

function isBetterAvg(candidate: AvgResult, best: AvgResult): boolean {
  if (candidate === null) return false;
  if (best === null) return true;
  if (best === 'dnf') return candidate !== 'dnf';
  if (candidate === 'dnf') return false;
  return candidate < best;
}

/**
 * Accepts solves ordered newest-first OR oldest-first; internally sorts chronologically
 * by timestamp (oldest -> newest) for accurate rolling averages & progression lines.
 */
export function sortSolvesChronological(solves: ReadonlyArray<SolveRecord>): SolveRecord[] {
  return [...solves].sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));
}

export function computeSessionStats(solves: ReadonlyArray<SolveRecord>): SessionStats {
  const ordered = sortSolvesChronological(solves);
  const count = ordered.length;
  const validValues: number[] = [];
  let dnfCount = 0;
  let best: number | null = null;
  let bestSolveId: string | null = null;

  for (const s of ordered) {
    const ms = effectiveMs(s);
    if (ms === null) {
      dnfCount++;
      continue;
    }
    validValues.push(ms);
    if (best === null || ms < best) {
      best = ms;
      bestSolveId = s.id;
    }
  }

  let mean: number | null = null;
  let stdDev: number | null = null;
  if (validValues.length > 0) {
    mean = validValues.reduce((acc, v) => acc + v, 0) / validValues.length;
    if (validValues.length >= 2) {
      const variance =
        validValues.reduce((acc, v) => acc + (v - mean!) * (v - mean!), 0) /
        validValues.length;
      stdDev = Math.sqrt(variance);
    }
  }

  let bestAo5: AvgResult = null;
  let bestAo12: AvgResult = null;
  let currentAo5: AvgResult = null;
  let currentAo12: AvgResult = null;

  for (let i = 0; i < ordered.length; i++) {
    if (i >= 4) {
      const ao5 = computeWcaAverage(ordered.slice(i - 4, i + 1));
      currentAo5 = ao5;
      if (isBetterAvg(ao5, bestAo5)) bestAo5 = ao5;
    }
    if (i >= 11) {
      const ao12 = computeWcaAverage(ordered.slice(i - 11, i + 1));
      currentAo12 = ao12;
      if (isBetterAvg(ao12, bestAo12)) bestAo12 = ao12;
    }
  }

  return {
    count,
    validCount: validValues.length,
    dnfCount,
    best,
    bestSolveId,
    bestAo5,
    bestAo12,
    currentAo5,
    currentAo12,
    mean,
    stdDev,
  };
}

export function computeProgressionSeries(
  solves: ReadonlyArray<SolveRecord>,
): ProgressionPoint[] {
  const ordered = sortSolvesChronological(solves);
  let runningBest = Infinity;

  return ordered.map((s, i) => {
    const ms = effectiveMs(s);
    const isPb = ms !== null && ms < runningBest;
    if (ms !== null && ms < runningBest) {
      runningBest = ms;
    }

    const ao5 = i >= 4 ? computeWcaAverage(ordered.slice(i - 4, i + 1)) : null;
    const ao12 = i >= 11 ? computeWcaAverage(ordered.slice(i - 11, i + 1)) : null;

    return {
      index: i + 1,
      id: s.id,
      singleMs: ms,
      penalty: s.penalty,
      rawMs: s.rawMs,
      ao5,
      ao12,
      isPb,
      scramble: s.scramble,
      timestamp: s.timestamp,
    };
  });
}

export function computeDistributionBuckets(
  solves: ReadonlyArray<SolveRecord>,
  maxBuckets = 8,
): DistributionBucket[] {
  const valid = solves
    .map((s) => effectiveMs(s))
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);

  if (valid.length === 0) return [];

  const min = valid[0];
  const max = valid[valid.length - 1];

  if (valid.length === 1 || max - min < 10) {
    return [
      {
        label: formatTime(min, 1),
        minMs: min,
        maxMs: max,
        count: valid.length,
      },
    ];
  }

  const bucketCount = Math.max(
    3,
    Math.min(maxBuckets, Math.ceil(Math.sqrt(valid.length) * 1.4)),
  );
  const step = (max - min) / bucketCount;

  const buckets: DistributionBucket[] = Array.from({ length: bucketCount }, (_, i) => {
    const lo = min + i * step;
    const hi = i === bucketCount - 1 ? max : min + (i + 1) * step;
    return {
      label: formatTime(lo, 1),
      minMs: lo,
      maxMs: hi,
      count: 0,
    };
  });

  for (const v of valid) {
    const rawIdx = Math.floor((v - min) / step);
    const idx = Math.max(0, Math.min(bucketCount - 1, rawIdx));
    buckets[idx].count++;
  }

  return buckets;
}

export function isValidSolveRecord(item: unknown): item is SolveRecord {
  if (!item || typeof item !== 'object') return false;
  const r = item as Record<string, unknown>;
  const eventValid = r.event === '3x3' || r.event === 'fto';
  const penaltyValid = r.penalty === 'ok' || r.penalty === '+2' || r.penalty === 'dnf';
  return (
    typeof r.id === 'string' &&
    r.id.length > 0 &&
    eventValid &&
    typeof r.sessionId === 'string' &&
    typeof r.rawMs === 'number' &&
    Number.isFinite(r.rawMs) &&
    r.rawMs >= 0 &&
    penaltyValid &&
    typeof r.scramble === 'string' &&
    typeof r.timestamp === 'number' &&
    Number.isFinite(r.timestamp)
  );
}

export function sanitizeSolves(raw: unknown): SolveRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isValidSolveRecord);
}

export function loadSolves(): SolveRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SOLVES_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeSolves(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveSolves(solves: ReadonlyArray<SolveRecord>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOLVES_STORAGE_KEY, JSON.stringify(solves));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function filterEventSolves(
  solves: ReadonlyArray<SolveRecord>,
  event: PuzzleEvent,
): SolveRecord[] {
  return solves.filter((s) => s.event === event);
}
