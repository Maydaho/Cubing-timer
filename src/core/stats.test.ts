import assert from 'node:assert/strict';
import test from 'node:test';
import { SolveRecord } from '../types/app.ts';
import {
  computeDistributionBuckets,
  computeProgressionSeries,
  computeSessionStats,
  computeWcaAverage,
  effectiveMs,
  formatAvg,
  formatTime,
  sanitizeSolves,
} from './stats.ts';

function makeSolve(
  id: string,
  rawMs: number,
  penalty: SolveRecord['penalty'] = 'ok',
  timestamp = Number(id.replace(/\D/g, '')) || 1,
): SolveRecord {
  return {
    id,
    event: 'fto',
    sessionId: 'default-fto',
    rawMs,
    penalty,
    scramble: 'U R F',
    timestamp,
  };
}

test('formatTime formats 2/3 decimals, minutes, +2, and DNF cleanly', () => {
  assert.equal(formatTime(12345, 2), '12.35');
  assert.equal(formatTime(12345, 3), '12.345');
  assert.equal(formatTime(14340, 2, '+2'), '14.34+');
  assert.equal(formatTime(62340, 2), '1:02.34');
  assert.equal(formatTime(62345, 3), '1:02.345');
  assert.equal(formatTime(10000, 2, 'dnf'), 'DNF');
  assert.equal(formatTime(null, 2), '—');
  assert.equal(formatAvg('dnf'), 'DNF');
  assert.equal(formatAvg(null), '—');
});

test('effectiveMs adds 2000 for +2 and returns null for DNF', () => {
  assert.equal(effectiveMs(makeSolve('s1', 10000, 'ok')), 10000);
  assert.equal(effectiveMs(makeSolve('s2', 10000, '+2')), 12000);
  assert.equal(effectiveMs(makeSolve('s3', 10000, 'dnf')), null);
});

test('computeWcaAverage trims best & worst and handles 1 DNF vs 2 DNFs', () => {
  const five = [
    makeSolve('s1', 10000),
    makeSolve('s2', 12000),
    makeSolve('s3', 14000),
    makeSolve('s4', 16000),
    makeSolve('s5', 20000),
  ];
  assert.equal(computeWcaAverage(five), 14000);

  const oneDnf = [...five.slice(0, 4), makeSolve('s5', 20000, 'dnf')];
  assert.equal(computeWcaAverage(oneDnf), 14000);

  const twoDnf = [
    makeSolve('s1', 10000),
    makeSolve('s2', 12000),
    makeSolve('s3', 14000),
    makeSolve('s4', 16000, 'dnf'),
    makeSolve('s5', 20000, 'dnf'),
  ];
  assert.equal(computeWcaAverage(twoDnf), 'dnf');
});

test('computeSessionStats and progression track PB, Ao5, Ao12, mean, and stdDev', () => {
  const solves = [
    makeSolve('s1', 15000, 'ok', 1),
    makeSolve('s2', 14000, 'ok', 2),
    makeSolve('s3', 13000, 'ok', 3),
    makeSolve('s4', 12000, 'ok', 4),
    makeSolve('s5', 11000, 'ok', 5),
    makeSolve('s6', 10000, '+2', 6), // 12000 effective
    makeSolve('s7', 9000, 'dnf', 7),
    makeSolve('s8', 11500, 'ok', 8),
    makeSolve('s9', 10500, 'ok', 9),
    makeSolve('s10', 12500, 'ok', 10),
    makeSolve('s11', 10200, 'ok', 11),
    makeSolve('s12', 10800, 'ok', 12),
  ];
  const stats = computeSessionStats(solves);
  assert.equal(stats.count, 12);
  assert.equal(stats.validCount, 11);
  assert.equal(stats.dnfCount, 1);
  assert.equal(stats.best, 10200);
  assert.equal(stats.bestSolveId, 's11');
  assert.equal(typeof stats.bestAo5, 'number');
  assert.equal(typeof stats.bestAo12, 'number');
  assert.equal(typeof stats.mean, 'number');
  assert.equal(typeof stats.stdDev, 'number');

  const series = computeProgressionSeries(solves);
  assert.equal(series.length, 12);
  assert.equal(series[0].isPb, true);
  assert.equal(series[1].isPb, true);
  assert.equal(series[6].singleMs, null);
  assert.equal(series[10].isPb, true);
  assert.equal(series[11].isPb, false);
});

test('computeDistributionBuckets sums exactly to valid solve count', () => {
  const solves = [10000, 10400, 11200, 11900, 12500, 13000, 14200, 15000].map((t, i) =>
    makeSolve(`s${i}`, t, 'ok', i + 1),
  );
  solves.push(makeSolve('s99', 8000, 'dnf', 99));
  const buckets = computeDistributionBuckets(solves);
  const total = buckets.reduce((acc, b) => acc + b.count, 0);
  assert.equal(total, 8);
  assert.ok(buckets.length >= 3);
});

test('sanitizeSolves drops malformed records cleanly', () => {
  const cleaned = sanitizeSolves([
    null,
    { id: '', event: 'fto' },
    { id: 'ok1', event: '3x3', sessionId: 'default-3x3', rawMs: 1234, penalty: 'ok', scramble: 'R', timestamp: 10 },
    { id: 'bad', event: '4x4', sessionId: 'x', rawMs: 100, penalty: 'ok', scramble: 'R', timestamp: 1 },
  ]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].id, 'ok1');
});
