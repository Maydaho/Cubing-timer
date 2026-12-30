/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { LivingPuzzleStage } from './components/LivingPuzzleStage';
import { SeamNavRail } from './components/SeamNavRail';
import { ShortcutsModal } from './components/ShortcutsModal';
import { SpaceTravelStage } from './components/SpaceTravelStage';
import { StudioDrawer } from './components/StudioDrawer';
import { SettingsView } from './components/views/SettingsView';
import { StatsShellView } from './components/views/StatsShellView';
import { TimerPhase, TimerShellView } from './components/views/TimerShellView';
import { TrainerShellView } from './components/views/TrainerShellView';
import { playTimerCue } from './core/audio';
import {
  CoachState,
  formatLocalDateKey,
  getCoachPrompt,
  loadCoachState,
  recordSessionMood,
  saveCoachState,
  SessionMood,
} from './core/coach';
import {
  advanceOrbitState,
  getRoomLightShift,
  INITIAL_ORBIT_STATE,
  OrbitState,
} from './core/orbit';
import {
  getEffectiveTheme,
  loadPreferences,
  sanitizePreferences,
  savePreferences,
} from './core/preferences';
import { generateScramble } from './core/scramble';
import { resolveGlobalShortcut } from './core/shortcuts';
import {
  computeSessionStats,
  filterEventSolves,
  loadSolves,
  saveSolves,
} from './core/stats';
import {
  getActiveColors,
  getOppositeModeTheme,
  getThemeMode,
  getTimerFontFamily,
  getUiFontFamily,
} from './core/themes';
import {
  AppView,
  Penalty,
  PuzzleEvent,
  SolveRecord,
  StudioThemeScope,
  UserPreferences,
} from './types/app';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('timer');
  const [orbit, setOrbit] = useState<OrbitState>(INITIAL_ORBIT_STATE);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [preferences, setPreferences] = useState<UserPreferences>(() => loadPreferences());
  const [coachState, setCoachState] = useState<CoachState>(() => loadCoachState());
  const [justHadRoughSolve, setJustHadRoughSolve] = useState(false);
  const [studioThemeScope, setStudioThemeScope] = useState<StudioThemeScope>('both');

  // Persisted solves (newest-first) & per-event active scrambles
  const [solves, setSolves] = useState<SolveRecord[]>(() => loadSolves());
  const [scrambles, setScrambles] = useState<Record<PuzzleEvent, string>>(() => ({
    fto: generateScramble('fto'),
    '3x3': generateScramble('3x3'),
  }));
  const [lastSolveId, setLastSolveId] = useState<string | null>(null);

  // Full timer engine state
  const [timerPhase, setTimerPhase] = useState<TimerPhase>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [inspectionElapsedMs, setInspectionElapsedMs] = useState(0);
  const [inspectionPenalty, setInspectionPenalty] = useState<Penalty>('ok');

  const timerPhaseRef = useRef<TimerPhase>('idle');
  const holdTimerRef = useRef<number | null>(null);
  const runRafRef = useRef<number | null>(null);
  const inspectRafRef = useRef<number | null>(null);
  const runStartMsRef = useRef<number>(0);
  const inspectStartMsRef = useRef<number>(0);
  const inspectPenaltyRef = useRef<Penalty>('ok');
  const inspectCuesRef = useRef<{ c8: boolean; c12: boolean; p2: boolean; dnf: boolean }>({
    c8: false,
    c12: false,
    p2: false,
    dnf: false,
  });
  const stopGuardRef = useRef(false);
  const pendingInspectRef = useRef(false);
  const prefsRef = useRef(preferences);
  const scramblesRef = useRef(scrambles);
  const solvesRef = useRef(solves);

  prefsRef.current = preferences;
  scramblesRef.current = scrambles;
  solvesRef.current = solves;

  const setPhase = useCallback((next: TimerPhase) => {
    timerPhaseRef.current = next;
    setTimerPhase(next);
  }, []);

  const padState: 'idle' | 'holding' | 'ready' =
    timerPhase === 'holding' ? 'holding' : timerPhase === 'ready' ? 'ready' : 'idle';

  const todayKey = formatLocalDateKey();
  const coachPrompt = getCoachPrompt(coachState, {
    today: todayKey,
    justHadRoughSolve,
  });

  const eventSolves = useMemo(
    () => filterEventSolves(solves, preferences.activeEvent),
    [solves, preferences.activeEvent],
  );
  const sessionStats = useMemo(() => computeSessionStats(eventSolves), [eventSolves]);

  // Persist solves whenever updated
  useEffect(() => {
    saveSolves(solves);
  }, [solves]);

  const stopLoops = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (runRafRef.current !== null) {
      cancelAnimationFrame(runRafRef.current);
      runRafRef.current = null;
    }
    if (inspectRafRef.current !== null) {
      cancelAnimationFrame(inspectRafRef.current);
      inspectRafRef.current = null;
    }
  }, []);

  useEffect(() => () => stopLoops(), [stopLoops]);

  const nextScrambleFor = useCallback((event: PuzzleEvent) => {
    setScrambles((prev) => ({
      ...prev,
      [event]: generateScramble(event),
    }));
  }, []);

  const togglePenalty = useCallback((id: string, penalty: '+2' | 'dnf') => {
    setSolves((prev) =>
      prev.map((s) =>
        s.id === id
          ? { ...s, penalty: s.penalty === penalty ? 'ok' : penalty }
          : s,
      ),
    );
  }, []);

  const deleteSolve = useCallback((id: string) => {
    setSolves((prev) => prev.filter((s) => s.id !== id));
    setLastSolveId((cur) => (cur === id ? null : cur));
  }, []);

  const clearEventSolves = useCallback((event: PuzzleEvent) => {
    setSolves((prev) => prev.filter((s) => s.event !== event));
    setLastSolveId(null);
  }, []);

  const startInspection = useCallback(() => {
    stopLoops();
    inspectStartMsRef.current = performance.now();
    inspectPenaltyRef.current = 'ok';
    inspectCuesRef.current = { c8: false, c12: false, p2: false, dnf: false };
    setInspectionElapsedMs(0);
    setInspectionPenalty('ok');
    setElapsedMs(0);
    setPhase('inspecting');

    const tick = () => {
      if (
        timerPhaseRef.current !== 'inspecting' &&
        timerPhaseRef.current !== 'holding' &&
        timerPhaseRef.current !== 'ready'
      ) {
        return;
      }
      const p = prefsRef.current;
      const dt = performance.now() - inspectStartMsRef.current;
      setInspectionElapsedMs(dt);

      const cues = inspectCuesRef.current;
      if (dt >= 8000 && !cues.c8) {
        cues.c8 = true;
        if (p.inspectionAudio) playTimerCue('inspect-8', p.soundVolume);
      }
      if (dt >= 12000 && !cues.c12) {
        cues.c12 = true;
        if (p.inspectionAudio) playTimerCue('inspect-12', p.soundVolume);
      }
      if (dt >= 15000 && !cues.p2) {
        cues.p2 = true;
        inspectPenaltyRef.current = '+2';
        setInspectionPenalty('+2');
        if (p.inspectionAudio) playTimerCue('inspect-plus2', p.soundVolume);
      }
      if (dt >= 17000 && !cues.dnf) {
        cues.dnf = true;
        inspectPenaltyRef.current = 'dnf';
        setInspectionPenalty('dnf');
        if (p.inspectionAudio) playTimerCue('inspect-dnf', p.soundVolume);
      }

      if (timerPhaseRef.current === 'inspecting' || timerPhaseRef.current === 'holding' || timerPhaseRef.current === 'ready') {
        inspectRafRef.current = requestAnimationFrame(tick);
      }
    };
    inspectRafRef.current = requestAnimationFrame(tick);
  }, [setPhase, stopLoops]);

  const startRunning = useCallback(() => {
    if (inspectRafRef.current !== null) {
      cancelAnimationFrame(inspectRafRef.current);
      inspectRafRef.current = null;
    }
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    runStartMsRef.current = performance.now();
    setElapsedMs(0);
    setPhase('running');

    const p = prefsRef.current;
    if (p.solveAudio) playTimerCue('start', p.soundVolume);

    const tick = () => {
      if (timerPhaseRef.current !== 'running') return;
      setElapsedMs(performance.now() - runStartMsRef.current);
      runRafRef.current = requestAnimationFrame(tick);
    };
    runRafRef.current = requestAnimationFrame(tick);
  }, [setPhase]);

  const stopRunning = useCallback(() => {
    const rawMs = Math.max(10, Math.round(performance.now() - runStartMsRef.current));
    if (runRafRef.current !== null) {
      cancelAnimationFrame(runRafRef.current);
      runRafRef.current = null;
    }
    const p = prefsRef.current;
    const penalty: Penalty = inspectPenaltyRef.current;
    const activeEvent = p.activeEvent;
    const solveScramble = scramblesRef.current[activeEvent];

    const record: SolveRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      event: activeEvent,
      sessionId: `default-${activeEvent}`,
      rawMs,
      penalty,
      scramble: solveScramble,
      timestamp: Date.now(),
    };

    const prevBest = computeSessionStats(filterEventSolves(solvesRef.current, activeEvent)).best;
    const eff = penalty === 'dnf' ? null : penalty === '+2' ? rawMs + 2000 : rawMs;
    const isPb = eff !== null && (prevBest === null || eff < prevBest);

    setSolves((prev) => [record, ...prev]);
    setLastSolveId(record.id);
    setElapsedMs(rawMs);
    setInspectionElapsedMs(0);
    setInspectionPenalty('ok');
    inspectPenaltyRef.current = 'ok';
    setPhase('stopped');
    nextScrambleFor(activeEvent);

    if (p.solveAudio) {
      playTimerCue(isPb ? 'pb' : 'stop', p.soundVolume);
    }
  }, [nextScrambleFor, setPhase]);

  const cancelTiming = useCallback(() => {
    stopLoops();
    pendingInspectRef.current = false;
    setInspectionElapsedMs(0);
    setInspectionPenalty('ok');
    inspectPenaltyRef.current = 'ok';
    setElapsedMs(0);
    setPhase('idle');
  }, [setPhase, stopLoops]);

  const startHold = useCallback(() => {
    if (stopGuardRef.current) return;
    const phase = timerPhaseRef.current;
    const p = prefsRef.current;

    if (phase === 'running') {
      stopGuardRef.current = true;
      stopRunning();
      return;
    }

    // First tap/press when inspection is enabled enters inspection on release
    if (p.inspectionEnabled && (phase === 'idle' || phase === 'stopped')) {
      pendingInspectRef.current = true;
      return;
    }

    if (phase === 'holding' || phase === 'ready') return;

    const returningFromInspect = phase === 'inspecting';
    if (p.holdDelayMs === 0) {
      setPhase('ready');
      if (p.solveAudio) playTimerCue('ready', p.soundVolume);
      return;
    }

    setPhase('holding');
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      if (timerPhaseRef.current === 'holding') {
        setPhase('ready');
        if (prefsRef.current.solveAudio) {
          playTimerCue('ready', prefsRef.current.soundVolume);
        }
      }
    }, returningFromInspect ? Math.min(p.holdDelayMs, 300) : p.holdDelayMs);
  }, [setPhase, stopRunning]);

  const endHold = useCallback(() => {
    if (stopGuardRef.current) {
      stopGuardRef.current = false;
      return;
    }

    if (pendingInspectRef.current) {
      pendingInspectRef.current = false;
      startInspection();
      return;
    }

    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    const phase = timerPhaseRef.current;
    if (phase === 'ready') {
      startRunning();
    } else if (phase === 'holding') {
      // Released early before charging finished — return to inspecting or idle/stopped
      setPhase(inspectRafRef.current !== null ? 'inspecting' : lastSolveId ? 'stopped' : 'idle');
    }
  }, [lastSolveId, setPhase, startInspection, startRunning]);

  const handleRecordMood = useCallback((mood: SessionMood) => {
    setJustHadRoughSolve(mood === 'rough');
    setCoachState((prev) => {
      const next = recordSessionMood(prev, mood);
      saveCoachState(next);
      return next;
    });
  }, []);

  const handleRoughSolve = useCallback(() => {
    setJustHadRoughSolve(true);
    setCoachState((prev) => {
      const next: CoachState = {
        ...prev,
        lastSessionMood: 'rough',
        lastRoughDate: formatLocalDateKey(),
        noteIndex: prev.noteIndex + 1,
      };
      saveCoachState(next);
      return next;
    });
  }, []);

  const navigateToView = useCallback(
    (nextView: AppView) => {
      if (nextView === 'trainer' && preferences.activeEvent === '3x3') return;
      if (nextView !== 'timer' && timerPhaseRef.current !== 'idle' && timerPhaseRef.current !== 'stopped') {
        cancelTiming();
      }
      setActiveView((prevView) => {
        if (prevView === nextView) return prevView;
        setOrbit((prevOrbit) =>
          advanceOrbitState(prevOrbit, nextView, preferences.activeEvent, prevView),
        );
        return nextView;
      });
    },
    [cancelTiming, preferences.activeEvent],
  );

  // Reset active timer readout whenever switching between FTO and 3x3
  const prevActiveEventRef = useRef<PuzzleEvent>(preferences.activeEvent);
  useEffect(() => {
    if (prevActiveEventRef.current !== preferences.activeEvent) {
      prevActiveEventRef.current = preferences.activeEvent;
      stopLoops();
      pendingInspectRef.current = false;
      stopGuardRef.current = false;
      setInspectionElapsedMs(0);
      setInspectionPenalty('ok');
      inspectPenaltyRef.current = 'ok';
      setElapsedMs(0);
      setLastSolveId(null);
      setPhase('idle');
    }
  }, [preferences.activeEvent, setPhase, stopLoops]);

  // If user switches to 3x3 while on Trainer (which is FTO-only), smoothly return to Timer
  useEffect(() => {
    if (preferences.activeEvent === '3x3' && activeView === 'trainer') {
      setActiveView('timer');
      setOrbit((prevOrbit) => advanceOrbitState(prevOrbit, 'timer', '3x3', 'trainer'));
    }
  }, [preferences.activeEvent, activeView]);

  const resolvedTheme =
    activeView === 'settings' && studioThemeScope === 'both'
      ? { theme: preferences.theme, customColors: preferences.customColors }
      : activeView === 'settings' && studioThemeScope !== 'both'
        ? getEffectiveTheme(preferences, studioThemeScope)
        : getEffectiveTheme(preferences, preferences.activeEvent);

  const ftoTheme = getEffectiveTheme(preferences, 'fto');
  const cubeTheme = getEffectiveTheme(preferences, '3x3');
  const ftoColors = getActiveColors(ftoTheme.theme, ftoTheme.customColors);
  const cubeColors = getActiveColors(cubeTheme.theme, cubeTheme.customColors);

  // Sync live custom CSS variables onto <html>
  useEffect(() => {
    const root = document.documentElement;
    const colors = getActiveColors(resolvedTheme.theme, resolvedTheme.customColors);
    const mode = getThemeMode(resolvedTheme.theme, resolvedTheme.customColors);

    root.setAttribute('data-theme', resolvedTheme.theme);
    root.setAttribute('data-surface', preferences.surfaceStyle);
    root.setAttribute('data-reduced-motion', String(preferences.reducedMotion));
    root.setAttribute('data-density', preferences.density);

    if (mode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    root.style.setProperty('--ot-bg', colors.bg);
    root.style.setProperty('--ot-surface', colors.surface);
    root.style.setProperty('--ot-surface-muted', colors.surfaceMuted);
    root.style.setProperty('--ot-border', colors.border);
    root.style.setProperty('--ot-text', colors.text);
    root.style.setProperty('--ot-text-muted', colors.textMuted);
    root.style.setProperty('--ot-text-subtle', colors.textMuted);
    root.style.setProperty('--ot-accent', colors.accent);
    root.style.setProperty('--ot-accent-hover', colors.accent);
    root.style.setProperty('--ot-accent-fg', colors.accentFg);
    root.style.setProperty('--ot-ready', colors.ready);
    root.style.setProperty('--ot-hold', colors.hold);
    root.style.setProperty('--ot-danger', colors.danger);

    root.style.setProperty('--ot-ui-font', getUiFontFamily(preferences.uiFont));
    root.style.setProperty('--ot-timer-font', getTimerFontFamily(preferences.timerFont));
    root.style.setProperty('--ot-radius', `${preferences.cornerRadiusPx}px`);
    root.style.setProperty(
      '--ot-glow-opacity',
      String((preferences.accentGlowStrength / 100) * 0.28),
    );
    root.style.setProperty(
      '--ot-panel-opacity',
      String(preferences.panelOpacity / 100),
    );

    savePreferences(preferences);
  }, [preferences, resolvedTheme.theme, resolvedTheme.customColors]);

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetPuzzleTheme = useCallback((event: PuzzleEvent) => {
    setPreferences((prev) => {
      if (!prev.puzzleThemes) return prev;
      const next = { ...prev.puzzleThemes };
      delete next[event];
      return {
        ...prev,
        puzzleThemes: Object.keys(next).length > 0 ? next : undefined,
      };
    });
  }, []);

  const resetPreferences = useCallback(() => {
    setStudioThemeScope('both');
    setPreferences(sanitizePreferences(null));
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName.toUpperCase());

      // While running on Timer, Escape cancels without saving and any other non-modifier key stops the solve
      if (timerPhaseRef.current === 'running' && activeView === 'timer') {
        if (event.key === 'Escape') {
          event.preventDefault();
          cancelTiming();
          return;
        }
        if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key) && !event.repeat) {
          event.preventDefault();
          stopGuardRef.current = true;
          stopRunning();
          return;
        }
        return;
      }

      if (event.key === 'Escape' && timerPhaseRef.current === 'inspecting') {
        event.preventDefault();
        cancelTiming();
        return;
      }

      // Tactile Stackmat Space hold / inspection trigger on Timer view
      if (
        event.code === 'Space' &&
        activeView === 'timer' &&
        !isTyping &&
        !shortcutsOpen &&
        !studioOpen
      ) {
        event.preventDefault();
        if (!event.repeat) startHold();
        return;
      }

      const action = resolveGlobalShortcut({
        key: event.key,
        code: event.code,
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey,
        targetTag: target?.tagName,
        activeEvent: preferences.activeEvent,
      });

      if (!action) return;

      switch (action.type) {
        case 'navigate':
          event.preventDefault();
          setShortcutsOpen(false);
          setStudioOpen(false);
          navigateToView(action.view);
          break;
        case 'toggle-event':
          event.preventDefault();
          setPreferences((prev) => {
            const nextEvent = prev.activeEvent === '3x3' ? 'fto' : '3x3';
            return {
              ...prev,
              activeEvent: nextEvent,
              activeSessionId: `default-${nextEvent}`,
            };
          });
          setLastSolveId(null);
          break;
        case 'toggle-theme':
          event.preventDefault();
          setPreferences((prev) => ({
            ...prev,
            theme: getOppositeModeTheme(prev.theme, prev.customColors),
          }));
          break;
        case 'toggle-focus':
          event.preventDefault();
          setPreferences((prev) => ({
            ...prev,
            layoutMode: prev.layoutMode === 'focus' ? 'standard' : 'focus',
          }));
          break;
        case 'toggle-shortcuts':
          event.preventDefault();
          setStudioOpen(false);
          setShortcutsOpen((open) => !open);
          break;
        case 'next-scramble':
          event.preventDefault();
          nextScrambleFor(prefsRef.current.activeEvent);
          break;
        case 'toggle-plus2': {
          event.preventDefault();
          const latest = filterEventSolves(solvesRef.current, prefsRef.current.activeEvent)[0];
          if (latest) togglePenalty(latest.id, '+2');
          break;
        }
        case 'toggle-dnf': {
          event.preventDefault();
          const latest = filterEventSolves(solvesRef.current, prefsRef.current.activeEvent)[0];
          if (latest) togglePenalty(latest.id, 'dnf');
          break;
        }
        case 'delete-latest': {
          event.preventDefault();
          const latest = filterEventSolves(solvesRef.current, prefsRef.current.activeEvent)[0];
          if (latest) deleteSolve(latest.id);
          break;
        }
        case 'close-modal':
          setShortcutsOpen(false);
          setStudioOpen(false);
          break;
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        endHold();
      } else if (stopGuardRef.current && timerPhaseRef.current !== 'running') {
        stopGuardRef.current = false;
      }
    };

    const handleBlur = () => {
      stopGuardRef.current = false;
      pendingInspectRef.current = false;
      if (timerPhaseRef.current === 'holding' || timerPhaseRef.current === 'ready') {
        endHold();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [
    activeView,
    preferences.activeEvent,
    shortcutsOpen,
    studioOpen,
    startHold,
    endHold,
    stopRunning,
    cancelTiming,
    nextScrambleFor,
    togglePenalty,
    deleteSolve,
    navigateToView,
  ]);

  const colors = getActiveColors(resolvedTheme.theme, resolvedTheme.customColors);
  const mode = getThemeMode(resolvedTheme.theme, resolvedTheme.customColors);
  const roomLightShift = getRoomLightShift(orbit.step);
  const isZenRunning = preferences.hideUiWhileTiming && timerPhase === 'running' && activeView === 'timer';

  const renderView = useCallback(
    (view: AppView) => {
      switch (view) {
        case 'timer':
          return (
            <TimerShellView
              preferences={preferences}
              padState={padState}
              timerPhase={timerPhase}
              elapsedMs={elapsedMs}
              inspectionElapsedMs={inspectionElapsedMs}
              inspectionPenalty={inspectionPenalty}
              scramble={scrambles[preferences.activeEvent]}
              eventSolves={eventSolves}
              sessionStats={sessionStats}
              lastSolveId={lastSolveId}
              onHoldStart={startHold}
              onHoldEnd={endHold}
              onNextScramble={() => nextScrambleFor(preferences.activeEvent)}
              onTogglePenalty={togglePenalty}
              onDeleteSolve={deleteSolve}
              onUpdatePreferences={updatePreferences}
              onNavigate={navigateToView}
            />
          );
        case 'stats':
          return (
            <StatsShellView
              activeEvent={preferences.activeEvent}
              decimals={preferences.decimals}
              eventSolves={eventSolves}
              onTogglePenalty={togglePenalty}
              onDeleteSolve={deleteSolve}
              onClearEventSolves={clearEventSolves}
              onNavigate={navigateToView}
            />
          );
        case 'trainer':
          return <TrainerShellView />;
        case 'settings':
          return (
            <SettingsView
              preferences={preferences}
              coachState={coachState}
              coachPrompt={coachPrompt}
              onRecordMood={handleRecordMood}
              onRoughSolve={handleRoughSolve}
              studioThemeScope={studioThemeScope}
              onChangeStudioThemeScope={setStudioThemeScope}
              onResetPuzzleTheme={resetPuzzleTheme}
              onUpdatePreferences={updatePreferences}
              onResetPreferences={resetPreferences}
              onOpenShortcuts={() => setShortcutsOpen(true)}
            />
          );
      }
    },
    [
      preferences,
      coachState,
      coachPrompt,
      handleRecordMood,
      handleRoughSolve,
      studioThemeScope,
      padState,
      timerPhase,
      elapsedMs,
      inspectionElapsedMs,
      inspectionPenalty,
      scrambles,
      eventSolves,
      sessionStats,
      lastSolveId,
      startHold,
      endHold,
      nextScrambleFor,
      togglePenalty,
      deleteSolve,
      clearEventSolves,
      updatePreferences,
      resetPuzzleTheme,
      resetPreferences,
      navigateToView,
    ],
  );

  return (
    <MotionConfig reducedMotion={preferences.reducedMotion ? 'always' : 'user'}>
      <div
        className="ot-canvas-backdrop relative flex h-[100dvh] w-full flex-col overflow-hidden text-[var(--ot-text)]"
        data-motif={preferences.backgroundMotif}
        data-view={activeView}
        data-event={preferences.activeEvent}
      >
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>

        {/* PlayStation 5–inspired volumetric corner ambient glow shifting gently as the world orbits */}
        <div
          aria-hidden="true"
          className="ot-ps5-light"
          style={{
            transform: preferences.reducedMotion
              ? 'none'
              : `translate3d(${roomLightShift.x}px, ${roomLightShift.y}px, 0) scale(1.06)`,
          }}
        />
        {preferences.backgroundMotif !== 'clean' && (
          <div
            aria-hidden="true"
            className="ot-ps5-ray"
            style={{
              opacity: 0.85,
            }}
          />
        )}

        {/* Delicate PS5 dust motes drifting softly in the upper-left corner beam */}
        {preferences.backgroundMotif !== 'clean' && (
          <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
            {[
              { x: '9%', y: '14%', s: 2.5, dur: '13s', delay: '0s' },
              { x: '18%', y: '24%', s: 1.8, dur: '17s', delay: '-4s' },
              { x: '27%', y: '11%', s: 2, dur: '15s', delay: '-7s' },
              { x: '14%', y: '38%', s: 1.5, dur: '19s', delay: '-2s' },
              { x: '34%', y: '28%', s: 2.2, dur: '16s', delay: '-9s' },
              { x: '22%', y: '46%', s: 1.6, dur: '14s', delay: '-5s' },
            ].map((m, idx) => (
              <span
                key={idx}
                className="ot-mote absolute rounded-full"
                style={{
                  left: m.x,
                  top: m.y,
                  width: `${m.s}px`,
                  height: `${m.s}px`,
                  backgroundColor: 'var(--ot-accent)',
                  boxShadow: '0 0 8px var(--ot-accent)',
                  ['--mote-dur' as string]: m.dur,
                  ['--mote-delay' as string]: m.delay,
                }}
              />
            ))}
          </div>
        )}

        {/* Subtle atmospheric perimeter vignette framing the 3D cube depth */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[2]"
          style={{
            boxShadow: 'inset 0 0 110px color-mix(in srgb, var(--ot-bg) 56%, transparent)',
          }}
        />

        {/* Living Three.js 3D FTO / 3x3 Puzzle with deep-space starfield & orbiting camera */}
        <LivingPuzzleStage
          activeView={activeView}
          orbitStep={orbit.step}
          activeEvent={preferences.activeEvent}
          studioThemeScope={studioThemeScope}
          accentHex={colors.accent}
          ftoAccentHex={ftoColors.accent}
          cubeAccentHex={cubeColors.accent}
          bgHex={colors.bg}
          secondaryHex={colors.ready}
          mode={mode}
          glowStrength={preferences.accentGlowStrength}
          visible={preferences.widgets.showGeometryArt}
          padState={padState}
          reducedMotion={preferences.reducedMotion}
        />

        {/* Preloaded 3D space-travel stage */}
        <main
          id="main-content"
          tabIndex={-1}
          className="relative z-10 flex flex-1 min-h-0 flex-col overflow-hidden"
        >
          <SpaceTravelStage
            activeView={activeView}
            activeEvent={preferences.activeEvent}
            orbitStep={orbit.step}
            reducedMotion={preferences.reducedMotion}
            renderView={renderView}
          />
        </main>

        {/* Single unified floating seam rail (fades in Zen mode while timing) */}
        <div
          className={`fixed inset-x-0 bottom-3 z-30 flex justify-center pointer-events-none transition-opacity duration-200 ${
            isZenRunning ? 'opacity-0' : 'opacity-100'
          }`}
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className={isZenRunning ? 'pointer-events-none' : 'pointer-events-auto'}>
            <SeamNavRail
              activeView={activeView}
              activeEvent={preferences.activeEvent}
              onSelectView={navigateToView}
            />
          </div>
        </div>

        <StudioDrawer
          open={studioOpen}
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
          onResetPreferences={resetPreferences}
          onClose={() => setStudioOpen(false)}
        />

        <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      </div>
    </MotionConfig>
  );
}
