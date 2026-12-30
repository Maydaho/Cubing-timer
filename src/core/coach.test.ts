import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialCoachState,
  getCoachPrompt,
  recordSessionMood,
  sanitizeCoachState,
} from './coach';

test('coach welcomes user warmly the next day after a rough session', () => {
  const yesterday = recordSessionMood(createInitialCoachState('2026-12-28'), 'rough', '2026-12-28');
  const note = getCoachPrompt(yesterday, { today: '2026-12-29' });
  assert.ok(note.length > 10);
  assert.match(note, /yesterday|back|tough|starts from zero/i);
});

test('coach rotates grounded encouragement on rough solve tap', () => {
  let state = createInitialCoachState('2026-12-29');
  const first = getCoachPrompt(state, { today: '2026-12-29', justHadRoughSolve: true });
  state = recordSessionMood(state, 'rough', '2026-12-29');
  const second = getCoachPrompt(state, { today: '2026-12-29', justHadRoughSolve: true });
  assert.notEqual(first, second);
});

test('sanitizeCoachState rejects invalid dates and moods cleanly', () => {
  const clean = sanitizeCoachState(
    { lastVisitDate: 'not-a-date', lastSessionMood: 'angry', noteIndex: -5 },
    '2026-12-29',
  );
  assert.equal(clean.lastVisitDate, '2026-12-29');
  assert.equal(clean.lastSessionMood, null);
  assert.equal(clean.noteIndex, 0);
});
