import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createSolved3x3,
  createSolvedFto,
  generate3x3Scramble,
  generateFtoScramble,
  simulate3x3Scramble,
  simulateFtoScramble,
} from './scramble.ts';

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('3x3 scramble avoids same consecutive face and redundant axis triples', () => {
  const axis: Record<string, number> = { U: 0, D: 0, L: 1, R: 1, F: 2, B: 2 };
  const scramble = generate3x3Scramble(200, seededRng(42));
  const tokens = scramble.split(' ');
  assert.equal(tokens.length, 200);
  for (let i = 1; i < tokens.length; i++) {
    assert.notEqual(tokens[i][0], tokens[i - 1][0]);
    if (i >= 2) {
      const sameAxis3 =
        axis[tokens[i][0]] === axis[tokens[i - 1][0]] &&
        axis[tokens[i][0]] === axis[tokens[i - 2][0]];
      assert.equal(sameAxis3, false);
    }
  }
});

test('3x3 simulator satisfies order-4 identity, move inverses, and color conservation', () => {
  const solved = createSolved3x3();
  for (const face of ['U', 'D', 'L', 'R', 'F', 'B']) {
    assert.deepEqual(simulate3x3Scramble(`${face} ${face} ${face} ${face}`), solved);
    assert.deepEqual(simulate3x3Scramble(`${face} ${face}'`), solved);
    assert.deepEqual(simulate3x3Scramble(`${face}2 ${face}2`), solved);
  }
  const scrambled = simulate3x3Scramble(generate3x3Scramble(25, seededRng(7)));
  const counts: Record<string, number> = {};
  for (const face of Object.values(scrambled)) {
    for (const c of face) counts[c] = (counts[c] ?? 0) + 1;
  }
  assert.equal(Object.keys(counts).length, 6);
  for (const n of Object.values(counts)) assert.equal(n, 9);
});

test('FTO scramble avoids repeating the same face consecutively', () => {
  const scramble = generateFtoScramble(150, seededRng(99));
  const tokens = scramble.split(' ');
  assert.equal(tokens.length, 150);
  const strip = (t: string) => t.replace("'", '');
  for (let i = 1; i < tokens.length; i++) {
    assert.notEqual(strip(tokens[i]), strip(tokens[i - 1]));
  }
});

test('FTO 3D geometry simulator satisfies order-3 identity, inverses, and color conservation', () => {
  const solved = createSolvedFto();
  for (const face of ['U', 'L', 'F', 'R', 'B', 'BL', 'BR', 'D']) {
    assert.deepEqual(simulateFtoScramble(`${face} ${face} ${face}`), solved, `${face}^3 should equal solved`);
    assert.deepEqual(simulateFtoScramble(`${face} ${face}'`), solved, `${face} ${face}' should equal solved`);
    assert.deepEqual(simulateFtoScramble(`${face}' ${face}' ${face}'`), solved, `(${face}')^3 should equal solved`);
  }
  const scrambled = simulateFtoScramble(generateFtoScramble(28, seededRng(13)));
  const counts: Record<string, number> = {};
  for (const face of Object.values(scrambled)) {
    assert.equal(face.length, 9);
    for (const c of face) counts[c] = (counts[c] ?? 0) + 1;
  }
  assert.equal(Object.keys(counts).length, 8);
  for (const n of Object.values(counts)) assert.equal(n, 9);
});
