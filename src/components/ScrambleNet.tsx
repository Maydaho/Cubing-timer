import { useMemo } from 'react';
import {
  CUBE_COLOR_HEX,
  CubeFaceName,
  FTO_COLOR_HEX,
  FTO_STICKER_SLOTS,
  FtoFaceName,
  simulate3x3Scramble,
  simulateFtoScramble,
} from '../core/scramble';
import { PuzzleEvent } from '../types/app';

interface ScrambleNetProps {
  event: PuzzleEvent;
  scramble: string;
  className?: string;
}

type Pt = readonly [number, number];

// Exact 2D vertex coordinates (vx = X-axis vertex, vy = Y-axis vertex, vz = Z-axis vertex)
// Front diamond shares center apex (+Z) so every adjacent face inside each diamond shares its exact 3D edge.
const FTO_NET_CORNERS: Record<FtoFaceName, readonly [Pt, Pt, Pt]> = {
  // Front diamond (+Z center = 52, 42)
  L: [
    [16, 42], // -X
    [52, 6],  // +Y
    [52, 42], // +Z
  ],
  U: [
    [88, 42], // +X
    [52, 6],  // +Y
    [52, 42], // +Z
  ],
  F: [
    [16, 42], // -X
    [52, 78], // -Y
    [52, 42], // +Z
  ],
  R: [
    [88, 42], // +X
    [52, 78], // -Y
    [52, 42], // +Z
  ],
  // Back diamond (-Z center = 144, 42)
  B: [
    [108, 42], // +X
    [144, 6],  // +Y
    [144, 42], // -Z
  ],
  BL: [
    [180, 42], // -X
    [144, 6],  // +Y
    [144, 42], // -Z
  ],
  BR: [
    [108, 42], // +X
    [144, 78], // -Y
    [144, 42], // -Z
  ],
  D: [
    [180, 42], // -X
    [144, 78], // -Y
    [144, 42], // -Z
  ],
};

function interpBary(corners: readonly [Pt, Pt, Pt], b: readonly [number, number, number]): Pt {
  return [
    corners[0][0] * b[0] + corners[1][0] * b[1] + corners[2][0] * b[2],
    corners[0][1] * b[0] + corners[1][1] * b[1] + corners[2][1] * b[2],
  ];
}

function FtoScrambleNet({ scramble, className }: { scramble: string; className?: string }) {
  const state = useMemo(() => simulateFtoScramble(scramble), [scramble]);

  return (
    <svg
      viewBox="0 0 196 86"
      className={className ?? 'w-full h-[76px]'}
      aria-label="FTO scramble preview net"
    >
      {FTO_STICKER_SLOTS.map((slot, idx) => {
        const corners = FTO_NET_CORNERS[slot.face];
        const p0 = interpBary(corners, slot.bary[0]);
        const p1 = interpBary(corners, slot.bary[1]);
        const p2 = interpBary(corners, slot.bary[2]);
        const colorKey = state[slot.face][slot.slotIndex];
        return (
          <polygon
            key={idx}
            points={`${p0[0].toFixed(1)},${p0[1].toFixed(1)} ${p1[0].toFixed(1)},${p1[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`}
            fill={FTO_COLOR_HEX[colorKey]}
            stroke="var(--ot-bg)"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
        );
      })}
      {/* Subtle outer diamond rims separating Front & Back halves cleanly */}
      <polygon
        points="52,6 88,42 52,78 16,42"
        fill="none"
        stroke="var(--ot-bg)"
        strokeWidth="1.8"
      />
      <polygon
        points="144,6 180,42 144,78 108,42"
        fill="none"
        stroke="var(--ot-bg)"
        strokeWidth="1.8"
      />
      <text
        x="52"
        y="85"
        textAnchor="middle"
        fill="var(--ot-text-muted)"
        fontSize="6.5"
        fontFamily="var(--ot-ui-font)"
      >
        Front
      </text>
      <text
        x="144"
        y="85"
        textAnchor="middle"
        fill="var(--ot-text-muted)"
        fontSize="6.5"
        fontFamily="var(--ot-ui-font)"
      >
        Back
      </text>
    </svg>
  );
}

const CUBE_FACE_POS: ReadonlyArray<{ face: CubeFaceName; x: number; y: number }> = [
  { face: 'U', x: 58, y: 3 },
  { face: 'L', x: 30, y: 31 },
  { face: 'F', x: 58, y: 31 },
  { face: 'R', x: 86, y: 31 },
  { face: 'B', x: 114, y: 31 },
  { face: 'D', x: 58, y: 59 },
];

function Cube3x3ScrambleNet({ scramble, className }: { scramble: string; className?: string }) {
  const state = useMemo(() => simulate3x3Scramble(scramble), [scramble]);
  const cell = 8;
  const gap = 1;

  return (
    <svg
      viewBox="0 0 170 88"
      className={className ?? 'w-full h-[76px]'}
      aria-label="3x3 scramble preview net"
    >
      {CUBE_FACE_POS.map(({ face, x, y }) => {
        const stickers = state[face];
        return (
          <g key={face} transform={`translate(${x}, ${y})`}>
            {stickers.map((colorKey, idx) => {
              const col = idx % 3;
              const row = Math.floor(idx / 3);
              return (
                <rect
                  key={idx}
                  x={col * (cell + gap)}
                  y={row * (cell + gap)}
                  width={cell}
                  height={cell}
                  rx="1.2"
                  fill={CUBE_COLOR_HEX[colorKey]}
                />
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

export function ScrambleNet({ event, scramble, className }: ScrambleNetProps) {
  return event === 'fto' ? (
    <FtoScrambleNet scramble={scramble} className={className} />
  ) : (
    <Cube3x3ScrambleNet scramble={scramble} className={className} />
  );
}
