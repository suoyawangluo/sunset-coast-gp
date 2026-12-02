// opponents.js — the three AI rivals of Sunset Coast GP. Each follows the
// racing line (the track's inside-biased line), brakes early for corners by
// reading the curvature ahead, and carries a small skill gap plus a gentle
// rubber band so the field stays close for the whole race instead of
// spreading out after lap one.

import { TRACK_LENGTH, curvatureAhead, pointAt, roadInfo } from './track.js';

export const RIVALS = [
  { name: 'Mara',   color: '#19c2e6', dark: '#0d7ea3', skill: 0.97, aggression: 0.9 },
  { name: 'Vex',    color: '#b06bff', dark: '#7d34d1', skill: 0.93, aggression: 0.7 },
  { name: 'Pip',    color: '#9be22e', dark: '#6aa813', skill: 0.89, aggression: 0.55 },
];

/** Seeded RNG so replays and screenshots are deterministic. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Drive one rival for a step. Returns the input object car.js understands.
 * `raceProgress` is the leader's total progress, used for the rubber band.
 */
export function driveRival(car, rival, dt, raceProgress, rng) {
  const info = roadInfo(car.x, car.y);
  const s = ((info.s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;

  // Look ahead along the racing line: further when fast, closer in corners.
  const look = 90 + Math.abs(car.speed) * 0.42;
  const target = pointAt(s + look, 0);
  // Blend the racing line's lateral offset in: aim at the line, not the centre.
  const line = pointAt(s + look, lineOffset(s + look));

  const dx = line.x - car.x, dy = line.y - car.y;
  const wantAngle = Math.atan2(dy, dx);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;

  // Corner speed: read curvature ahead and brake before the bend, not in it.
  const curve = Math.abs(curvatureAhead(s, 130));
  const cornerSpeed = 660 - Math.min(430, curve * 5200);
  let targetSpeed = cornerSpeed * rival.skill;

  // Rubber band: a rival far behind gets a little extra pace, a runaway
  // leader is reined in — the field stays close without feeling fake.
  const gap = raceProgress - car.progress;
  if (gap > 700) targetSpeed *= 1.10;
  else if (gap < -900) targetSpeed *= 0.94;
  if (car.offRoad) targetSpeed *= 0.6;

  const input = { up: false, down: false, left: false, right: false, drift: false };
  if (car.speed < targetSpeed) input.up = true;
  else if (car.speed > targetSpeed + 40) input.down = true;

  if (diff > 0.06) input.right = true;
  else if (diff < -0.06) input.left = true;

  // The most aggressive rival drifts the hairpin; the others lift instead.
  if (Math.abs(diff) > 0.55 && Math.abs(car.speed) > 300 && rival.aggression > 0.8) {
    input.drift = true;
  }

  // Occasional human wobble: a tiny steering jitter so rivals don't look
  // like they run on rails. Deterministic in shot mode via the shared rng.
  if (rng && rng() < 0.02) {
    if (rng() < 0.5) input.left = !input.left; else input.right = !input.right;
  }

  return input;
}

/** Lateral offset of the racing line at arc position s (mirrors track.js). */
function lineOffset(s) {
  const wrapped = ((s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  // Reuse the precomputed line by sampling it through pointAt on the line:
  // approximate with the curvature sign — cheap and close enough for aiming.
  const c = curvatureAhead(s, 0);
  return Math.max(-26, Math.min(26, -c * 260));
}
