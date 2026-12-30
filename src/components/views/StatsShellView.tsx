import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  computeDistributionBuckets,
  computeProgressionSeries,
  computeSessionStats,
  effectiveMs,
  formatAvg,
  formatTime,
  ProgressionPoint,
} from '../../core/stats';
import { AppView, DecimalPrecision, PuzzleEvent, SolveRecord } from '../../types/app';

interface StatsShellViewProps {
  activeEvent: PuzzleEvent;
  decimals: DecimalPrecision;
  eventSolves: SolveRecord[];
  onTogglePenalty: (id: string, penalty: '+2' | 'dnf') => void;
  onDeleteSolve: (id: string) => void;
  onClearEventSolves: (event: PuzzleEvent) => void;
  onNavigate: (view: AppView) => void;
}

function buildLinePath(
  points: ReadonlyArray<{ x: number; y: number } | null>,
): string {
  let d = '';
  let penDown = false;
  for (const pt of points) {
    if (!pt) {
      penDown = false;
      continue;
    }
    d += `${penDown ? 'L' : 'M'}${pt.x.toFixed(1)},${pt.y.toFixed(1)} `;
    penDown = true;
  }
  return d.trim();
}

function ProgressionChart({
  series,
  decimals,
}: {
  series: ReadonlyArray<ProgressionPoint>;
  decimals: DecimalPrecision;
}) {
  const [showSingle, setShowSingle] = useState(true);
  const [showAo5, setShowAo5] = useState(true);
  const [showAo12, setShowAo12] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const validValues = useMemo(() => {
    const vals: number[] = [];
    for (const p of series) {
      if (p.singleMs !== null) vals.push(p.singleMs);
      if (typeof p.ao5 === 'number') vals.push(p.ao5);
      if (typeof p.ao12 === 'number') vals.push(p.ao12);
    }
    return vals;
  }, [series]);

  if (validValues.length === 0) {
    return (
      <div className="mt-5 flex h-60 items-center justify-center rounded-lg border border-dashed border-[var(--ot-border)] bg-[var(--ot-surface-muted-panel)]/40 text-center px-4">
        <p className="text-sm text-[var(--ot-text-muted)]">
          Record solves in the Timer workspace to populate live progression graphs.
        </p>
      </div>
    );
  }

  const W = 720;
  const H = 248;
  const padL = 52;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const rawMin = Math.min(...validValues);
  const rawMax = Math.max(...validValues);
  const span = Math.max(800, rawMax - rawMin);
  const minY = Math.max(0, rawMin - span * 0.12);
  const maxY = rawMax + span * 0.12;
  const ySpan = Math.max(1, maxY - minY);

  const xOf = (i: number) =>
    series.length <= 1 ? padL + innerW / 2 : padL + (i / (series.length - 1)) * innerW;
  const yOf = (ms: number) => padT + innerH - ((ms - minY) / ySpan) * innerH;

  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const ms = minY + t * ySpan;
    return { ms, y: yOf(ms) };
  });

  const singleCoords = series.map((p, i) =>
    p.singleMs !== null ? { x: xOf(i), y: yOf(p.singleMs) } : null,
  );
  const ao5Coords = series.map((p, i) =>
    typeof p.ao5 === 'number' ? { x: xOf(i), y: yOf(p.ao5) } : null,
  );
  const ao12Coords = series.map((p, i) =>
    typeof p.ao12 === 'number' ? { x: xOf(i), y: yOf(p.ao12) } : null,
  );

  const hovered = hoverIdx !== null ? series[hoverIdx] ?? null : null;

  return (
    <div className="mt-4">
      {/* Interactive series toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="inline-flex flex-wrap items-center gap-1.5">
          {[
            { label: 'Single', active: showSingle, toggle: () => setShowSingle((v) => !v), color: 'var(--ot-text)' },
            { label: 'Ao5', active: showAo5, toggle: () => setShowAo5((v) => !v), color: 'var(--ot-accent)' },
            { label: 'Ao12', active: showAo12, toggle: () => setShowAo12((v) => !v), color: 'var(--ot-ready)' },
          ].map((s) => (
            <button
              key={s.label}
              type="button"
              aria-pressed={s.active}
              onClick={s.toggle}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-opacity cursor-pointer ${
                s.active
                  ? 'border-[var(--ot-border)] bg-[var(--ot-surface-muted-panel)] text-[var(--ot-text)]'
                  : 'border-transparent text-[var(--ot-text-muted)] opacity-55 hover:opacity-85'
              }`}
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-3.5 rounded-full"
                style={{ backgroundColor: s.color }}
              />
              <span>{s.label}</span>
            </button>
          ))}
        </div>

        <div className="text-[11px] font-mono text-[var(--ot-text-muted)] font-tabular min-h-[16px]">
          {hovered ? (
            <span>
              #{hovered.index} · Single{' '}
              <strong className="text-[var(--ot-text)]">
                {hovered.penalty === 'dnf'
                  ? 'DNF'
                  : formatTime(hovered.singleMs, decimals, hovered.penalty)}
              </strong>
              {hovered.ao5 !== null && (
                <>
                  {' '}· Ao5 <strong className="text-[var(--ot-accent)]">{formatAvg(hovered.ao5, decimals)}</strong>
                </>
              )}
              {hovered.ao12 !== null && (
                <>
                  {' '}· Ao12 <strong className="text-[var(--ot-ready)]">{formatAvg(hovered.ao12, decimals)}</strong>
                </>
              )}
            </span>
          ) : (
            <span>Hover chart to inspect solves</span>
          )}
        </div>
      </div>

      <div className="relative w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-[240px] select-none"
          role="img"
          aria-label="Solve progression chart"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal gridlines */}
          {gridTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={padL}
                y1={tick.y}
                x2={W - padR}
                y2={tick.y}
                stroke="var(--ot-border)"
                strokeDasharray="3 4"
                strokeWidth="0.8"
                opacity="0.65"
              />
              <text
                x={padL - 8}
                y={tick.y + 3.5}
                textAnchor="end"
                fill="var(--ot-text-muted)"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {formatTime(tick.ms, 1)}
              </text>
            </g>
          ))}

          {/* Hover vertical crosshair */}
          {hoverIdx !== null && (
            <line
              x1={xOf(hoverIdx)}
              y1={padT}
              x2={xOf(hoverIdx)}
              y2={H - padB}
              stroke="var(--ot-accent)"
              strokeWidth="1"
              strokeDasharray="2 3"
              opacity="0.7"
            />
          )}

          {/* Lines */}
          {showSingle && (
            <path
              d={buildLinePath(singleCoords)}
              fill="none"
              stroke="var(--ot-text)"
              strokeWidth="1.6"
              strokeOpacity="0.45"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          {showAo5 && (
            <path
              d={buildLinePath(ao5Coords)}
              fill="none"
              stroke="var(--ot-accent)"
              strokeWidth="2.2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          {showAo12 && (
            <path
              d={buildLinePath(ao12Coords)}
              fill="none"
              stroke="var(--ot-ready)"
              strokeWidth="2.2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Points (PB rings + DNF ticks + hover dot) */}
          {showSingle &&
            series.map((p, i) => {
              const x = xOf(i);
              if (p.singleMs === null) {
                return (
                  <g key={p.id}>
                    <circle cx={x} cy={padT + 4} r="3" fill="var(--ot-danger)" opacity="0.9" />
                  </g>
                );
              }
              const y = yOf(p.singleMs);
              const isHov = hoverIdx === i;
              if (p.isPb || isHov || series.length <= 40) {
                return (
                  <circle
                    key={p.id}
                    cx={x}
                    cy={y}
                    r={isHov ? 4.5 : p.isPb ? 3.5 : 2.1}
                    fill={p.isPb ? 'var(--ot-ready)' : 'var(--ot-text)'}
                    stroke="var(--ot-bg)"
                    strokeWidth={isHov || p.isPb ? '1.4' : '0.8'}
                    opacity={isHov || p.isPb ? 1 : 0.72}
                  />
                );
              }
              return null;
            })}

          {/* Invisible hit columns for crisp hover across whole width */}
          {series.map((p, i) => {
            const x = xOf(i);
            const colW = series.length <= 1 ? innerW : innerW / Math.max(1, series.length - 1);
            return (
              <rect
                key={`hit-${p.id}`}
                x={Math.max(padL, x - colW / 2)}
                y={padT}
                width={colW}
                height={innerH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            );
          })}

          {/* X-axis endpoints */}
          <text
            x={padL}
            y={H - 8}
            fill="var(--ot-text-muted)"
            fontSize="10"
            fontFamily="var(--font-mono)"
          >
            #1
          </text>
          {series.length > 1 && (
            <text
              x={W - padR}
              y={H - 8}
              textAnchor="end"
              fill="var(--ot-text-muted)"
              fontSize="10"
              fontFamily="var(--font-mono)"
            >
              #{series.length}
            </text>
          )}
        </svg>
      </div>
    </div>
  );
}

function DistributionChart({
  solves,
  mean,
  stdDev,
  decimals,
}: {
  solves: ReadonlyArray<SolveRecord>;
  mean: number | null;
  stdDev: number | null;
  decimals: DecimalPrecision;
}) {
  const buckets = useMemo(() => computeDistributionBuckets(solves, 8), [solves]);
  const [hoveredBin, setHoveredBin] = useState<number | null>(null);

  if (buckets.length === 0) {
    return (
      <div className="mt-5 flex h-60 items-center justify-center rounded-lg border border-dashed border-[var(--ot-border)] bg-[var(--ot-surface-muted-panel)]/40 text-center px-4">
        <p className="text-sm text-[var(--ot-text-muted)]">No distribution data yet.</p>
      </div>
    );
  }

  const maxCount = Math.max(1, ...buckets.map((b) => b.count));
  const active = hoveredBin !== null ? buckets[hoveredBin] ?? null : null;

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between text-[11px] text-[var(--ot-text-muted)] font-mono font-tabular min-h-[18px] mb-3">
        {active ? (
          <span>
            {formatTime(active.minMs, 1)}–{formatTime(active.maxMs, 1)}:{' '}
            <strong className="text-[var(--ot-text)]">{active.count}</strong>{' '}
            {active.count === 1 ? 'solve' : 'solves'}
          </span>
        ) : (
          <span>
            Mean {mean !== null ? formatTime(mean, decimals) : '—'} · σ{' '}
            {stdDev !== null ? formatTime(stdDev, 2) : '—'}
          </span>
        )}
      </div>

      <div
        className="flex h-[200px] items-end gap-1.5 border-b border-[var(--ot-border)] pb-1 px-1"
        onMouseLeave={() => setHoveredBin(null)}
      >
        {buckets.map((bin, idx) => {
          const pct = Math.max(4, (bin.count / maxCount) * 100);
          const isHov = hoveredBin === idx;
          return (
            <div
              key={`${bin.label}-${idx}`}
              onMouseEnter={() => setHoveredBin(idx)}
              className="group relative flex flex-1 h-full flex-col justify-end items-center cursor-default"
            >
              {bin.count > 0 && (
                <span className="mb-1 text-[10px] font-mono font-tabular text-[var(--ot-text-muted)]">
                  {bin.count}
                </span>
              )}
              <div
                className="w-full rounded-t transition-all duration-150"
                style={{
                  height: bin.count === 0 ? '2px' : `${pct}%`,
                  backgroundColor: isHov ? 'var(--ot-ready)' : 'var(--ot-accent)',
                  opacity: bin.count === 0 ? 0.2 : isHov ? 1 : 0.8,
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono font-tabular text-[var(--ot-text-muted)]">
        <span>{buckets[0].label}</span>
        {buckets.length > 1 && <span>{formatTime(buckets[buckets.length - 1].maxMs, 1)}</span>}
      </div>
    </div>
  );
}

export function StatsShellView({
  activeEvent,
  decimals,
  eventSolves,
  onTogglePenalty,
  onDeleteSolve,
  onClearEventSolves,
  onNavigate,
}: StatsShellViewProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  const stats = useMemo(() => computeSessionStats(eventSolves), [eventSolves]);
  const series = useMemo(() => computeProgressionSeries(eventSolves), [eventSolves]);

  const meanDetail =
    stats.validCount > 0
      ? `${stats.validCount} valid${stats.dnfCount > 0 ? ` · ${stats.dnfCount} DNF` : ''}${stats.stdDev !== null ? ` · σ ${formatTime(stats.stdDev, 2)}` : ''}`
      : '0 valid solves';

  return (
    <div className="relative z-10 mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--ot-border)] pb-5">
        <div>
          <h1 className="font-[var(--font-display)] text-2xl font-semibold tracking-tight text-[var(--ot-text)]">
            Statistics &amp; Analytics
          </h1>
          <p className="mt-1 text-sm text-[var(--ot-text-muted)]">
            {activeEvent === '3x3' ? '3x3 Cube' : 'Face-Turning Octahedron'} · Real-time averages, trends, and distribution charts
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('timer')}
          className="h-9 rounded-lg border border-[var(--ot-border)] bg-[var(--ot-surface-panel)] px-4 text-xs font-semibold text-[var(--ot-text)] hover:bg-[var(--ot-surface-muted)] transition-colors whitespace-nowrap cursor-pointer"
        >
          Back to Timer
        </button>
      </div>

      {/* KPI Row */}
      <section
        aria-label="Key metrics"
        className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4"
      >
        {[
          {
            label: 'Personal Best',
            value: stats.best !== null ? formatTime(stats.best, decimals) : '—',
            detail: stats.best !== null ? 'Fastest valid single' : 'Single solve',
          },
          {
            label: 'Best Ao5',
            value: formatAvg(stats.bestAo5, decimals),
            detail: stats.currentAo5 !== null ? `Current ${formatAvg(stats.currentAo5, decimals)}` : 'Need 5 solves',
          },
          {
            label: 'Best Ao12',
            value: formatAvg(stats.bestAo12, decimals),
            detail: stats.currentAo12 !== null ? `Current ${formatAvg(stats.currentAo12, decimals)}` : 'Need 12 solves',
          },
          {
            label: 'Session Mean',
            value: stats.mean !== null ? formatTime(stats.mean, decimals) : '—',
            detail: meanDetail,
          },
        ].map((kpi) => (
          <div key={kpi.label} className="ot-panel p-5">
            <p className="text-xs font-medium text-[var(--ot-text-muted)]">{kpi.label}</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-[var(--ot-text)] font-tabular">
              {kpi.value}
            </p>
            <p className="mt-1 text-xs text-[var(--ot-text-subtle)]">{kpi.detail}</p>
          </div>
        ))}
      </section>

      {/* Interactive Progression & Distribution Charts */}
      <section className="mt-6 grid gap-5 lg:grid-cols-3">
        <div className="ot-panel lg:col-span-2 p-6">
          <h2 className="font-[var(--font-display)] text-base font-semibold text-[var(--ot-text)]">
            Progression timeline
          </h2>
          <p className="mt-1 text-xs text-[var(--ot-text-muted)]">
            Single solve trajectory with rolling WCA Ao5 and Ao12 overlays.
          </p>
          <ProgressionChart series={series} decimals={decimals} />
        </div>

        <div className="ot-panel p-6">
          <h2 className="font-[var(--font-display)] text-base font-semibold text-[var(--ot-text)]">
            Time distribution
          </h2>
          <p className="mt-1 text-xs text-[var(--ot-text-muted)]">
            Bucket histogram &amp; standard deviation breakdown.
          </p>
          <DistributionChart
            solves={eventSolves}
            mean={stats.mean}
            stdDev={stats.stdDev}
            decimals={decimals}
          />
        </div>
      </section>

      {/* Solve Log */}
      {eventSolves.length > 0 && (
        <section aria-label="Solve log" className="mt-6 ot-panel p-6 pb-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ot-border)] pb-3">
            <div>
              <h2 className="font-[var(--font-display)] text-base font-semibold text-[var(--ot-text)]">
                Solve history
              </h2>
              <p className="text-xs text-[var(--ot-text-muted)]">
                {stats.count} {stats.count === 1 ? 'solve' : 'solves'} saved for {activeEvent === '3x3' ? '3x3' : 'FTO'}
              </p>
            </div>
            {confirmClear ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearEventSolves(activeEvent);
                    setConfirmClear(false);
                  }}
                  className="h-8 rounded-md bg-[var(--ot-danger)] px-3 text-xs font-semibold text-[#1b0b08] cursor-pointer"
                >
                  Confirm clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="h-8 rounded-md border border-[var(--ot-border)] px-3 text-xs font-medium text-[var(--ot-text-muted)] hover:text-[var(--ot-text)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="h-8 rounded-md border border-[var(--ot-border)] bg-[var(--ot-surface-panel)] px-3 text-xs font-medium text-[var(--ot-text-muted)] hover:text-[var(--ot-danger)] transition-colors cursor-pointer"
              >
                Clear {activeEvent === '3x3' ? '3x3' : 'FTO'} solves
              </button>
            )}
          </div>

          <div className="mt-2 overflow-x-auto ot-thin-scroll max-h-[320px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[var(--ot-surface-panel)] text-[11px] text-[var(--ot-text-muted)] border-b border-[var(--ot-border)]">
                <tr>
                  <th className="py-2 pr-3 font-medium">#</th>
                  <th className="py-2 pr-3 font-medium">Time</th>
                  <th className="py-2 pr-3 font-medium">Scramble</th>
                  <th className="py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ot-border)]/50">
                {eventSolves.map((solve, idx) => {
                  const num = eventSolves.length - idx;
                  const isPb = solve.id === stats.bestSolveId;
                  const display =
                    solve.penalty === 'dnf'
                      ? 'DNF'
                      : formatTime(effectiveMs(solve), decimals, solve.penalty);
                  return (
                    <tr key={solve.id}>
                      <td className="py-2 pr-3 font-mono text-[var(--ot-text-muted)] font-tabular">
                        {num}
                      </td>
                      <td className="py-2 pr-3 font-mono font-semibold font-tabular whitespace-nowrap">
                        <span
                          className={
                            solve.penalty === 'dnf'
                              ? 'text-[var(--ot-danger)]'
                              : isPb
                                ? 'text-[var(--ot-ready)]'
                                : 'text-[var(--ot-text)]'
                          }
                        >
                          {display}
                        </span>
                        {isPb && (
                          <span className="ml-2 text-[10px] font-medium text-[var(--ot-ready)]">
                            PB
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-[var(--ot-text-muted)] max-w-[420px] truncate">
                        {solve.scramble}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onTogglePenalty(solve.id, '+2')}
                            aria-pressed={solve.penalty === '+2'}
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                              solve.penalty === '+2'
                                ? 'bg-[var(--ot-hold)] text-[#1b0b08]'
                                : 'text-[var(--ot-text-muted)] hover:text-[var(--ot-text)]'
                            }`}
                          >
                            +2
                          </button>
                          <button
                            type="button"
                            onClick={() => onTogglePenalty(solve.id, 'dnf')}
                            aria-pressed={solve.penalty === 'dnf'}
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                              solve.penalty === 'dnf'
                                ? 'bg-[var(--ot-danger)] text-[#1b0b08]'
                                : 'text-[var(--ot-text-muted)] hover:text-[var(--ot-text)]'
                            }`}
                          >
                            DNF
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSolve(solve.id)}
                            aria-label={`Delete solve ${num}`}
                            className="p-1 rounded text-[var(--ot-text-muted)] hover:text-[var(--ot-danger)] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
