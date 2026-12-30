export type SessionMood = 'great' | 'steady' | 'rough';

export interface CoachState {
  lastVisitDate: string; // YYYY-MM-DD
  lastSessionMood: SessionMood | null;
  lastRoughDate: string | null;
  noteIndex: number;
}

export const COACH_STORAGE_KEY = 'octatimer.coach.v1';

const ROUGH_SOLVE_NOTES: readonly string[] = [
  'Shake it out. Drop your TPS 10% on the next one and look ahead.',
  'One messy solve does not touch your average. Reset your grip and go again.',
  'Lockups happen. Breathe once, take a clean warmup solve.',
  'Bad solves usually mean you are pushing faster than your recognition. Ease back slightly.',
  'Step back for ten seconds, stretch your wrists, then take an easy one.',
  'Ignore the clock on the next solve—just aim for smooth turning.',
];

const NEXT_DAY_AFTER_ROUGH_NOTES: readonly string[] = [
  'Yesterday was rough—fresh eyes today usually shave seconds off.',
  'Glad you are back. Forget yesterday’s lockups; first five are just warmup.',
  'Tough days happen to everyone. Today starts from zero.',
  'Yesterday is done. Slow turning early builds a much better session.',
];

const GREAT_SESSION_NOTES: readonly string[] = [
  'Nice momentum from yesterday. Stay loose and trust your lookahead.',
  'You were clicking last session—ease in and let the rhythm come back.',
  'Solid pace lately. Keep the shoulders relaxed during inspection.',
];

const STEADY_NOTES: readonly string[] = [
  'Consistency beats single lucky solves. Take your time in inspection.',
  'Warm up the wrists before chasing a PB.',
  'Keep an eye on pauses between steps today.',
  'Clean turning first, speed second.',
];

export function formatLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createInitialCoachState(today: string = formatLocalDateKey()): CoachState {
  return {
    lastVisitDate: today,
    lastSessionMood: null,
    lastRoughDate: null,
    noteIndex: 0,
  };
}

export function sanitizeCoachState(raw: unknown, today: string = formatLocalDateKey()): CoachState {
  if (!raw || typeof raw !== 'object') return createInitialCoachState(today);
  const input = raw as Partial<Record<keyof CoachState, unknown>>;
  const validMood =
    input.lastSessionMood === 'great' ||
    input.lastSessionMood === 'steady' ||
    input.lastSessionMood === 'rough'
      ? input.lastSessionMood
      : null;
  const lastVisitDate =
    typeof input.lastVisitDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.lastVisitDate)
      ? input.lastVisitDate
      : today;
  const lastRoughDate =
    typeof input.lastRoughDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.lastRoughDate)
      ? input.lastRoughDate
      : null;
  const noteIndex =
    typeof input.noteIndex === 'number' && Number.isFinite(input.noteIndex) && input.noteIndex >= 0
      ? Math.floor(input.noteIndex)
      : 0;
  return {
    lastVisitDate,
    lastSessionMood: validMood,
    lastRoughDate,
    noteIndex,
  };
}

export function loadCoachState(today: string = formatLocalDateKey()): CoachState {
  if (typeof window === 'undefined') return createInitialCoachState(today);
  try {
    const raw = window.localStorage.getItem(COACH_STORAGE_KEY);
    if (!raw) return createInitialCoachState(today);
    return sanitizeCoachState(JSON.parse(raw), today);
  } catch {
    return createInitialCoachState(today);
  }
}

export function saveCoachState(state: CoachState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COACH_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage quota or private mode
  }
}

export function recordSessionMood(
  state: CoachState,
  mood: SessionMood,
  today: string = formatLocalDateKey(),
): CoachState {
  return {
    lastVisitDate: today,
    lastSessionMood: mood,
    lastRoughDate: mood === 'rough' ? today : state.lastRoughDate,
    noteIndex: state.noteIndex + 1,
  };
}

export function getCoachPrompt(
  state: CoachState,
  options: { today?: string; justHadRoughSolve?: boolean } = {},
): string {
  const today = options.today ?? formatLocalDateKey();

  if (options.justHadRoughSolve) {
    return ROUGH_SOLVE_NOTES[state.noteIndex % ROUGH_SOLVE_NOTES.length];
  }

  const returningNewDay = state.lastVisitDate !== today;
  if (returningNewDay && state.lastSessionMood === 'rough') {
    return NEXT_DAY_AFTER_ROUGH_NOTES[state.noteIndex % NEXT_DAY_AFTER_ROUGH_NOTES.length];
  }

  if (state.lastSessionMood === 'rough' && state.lastRoughDate && state.lastRoughDate < today) {
    return NEXT_DAY_AFTER_ROUGH_NOTES[state.noteIndex % NEXT_DAY_AFTER_ROUGH_NOTES.length];
  }

  if (state.lastSessionMood === 'rough') {
    return ROUGH_SOLVE_NOTES[state.noteIndex % ROUGH_SOLVE_NOTES.length];
  }

  if (state.lastSessionMood === 'great') {
    return GREAT_SESSION_NOTES[state.noteIndex % GREAT_SESSION_NOTES.length];
  }

  return STEADY_NOTES[state.noteIndex % STEADY_NOTES.length];
}
