// track.js — Sunset Coast: one closed loop by the sea, built from a Catmull-Rom
// spline through hand-placed control points. A sampled centreline drives
// everything: distance-to-road tests, lap checkpoints, the AI racing line and
// the minimap. The shape is the game's signature: a long beach straight, a
// hairpin at the lighthouse, S-curves through the palms, and a fast kink home.

// Control points of the loop (world units, y grows downwards). The loop runs
// clockwise so the sea stays on the driver's right down the main straight.
const CONTROL = [
  [300, 1500], [700, 1750], [1300, 1830], [1900, 1760], [2450, 1600],
  [2900, 1380], [3180, 1080], [3260, 760], [3100, 470], [2750, 300],
  [2280, 260], [1850, 330], [1500, 480], [1180, 430], [820, 300],
  [480, 380], [260, 700], [180, 1050], [190, 1330],
];

export const ROAD_HALF = 58;      // half width of the asphalt
export const WORLD_W = 3500;
export const WORLD_H = 2150;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Sample the closed spline into a dense polyline with arc-length bookkeeping.
function buildCentreline() {
  const pts = [];
  const n = CONTROL.length;
  const PER = 24;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let k = 0; k < PER; k++) pts.push(catmullRom(p0, p1, p2, p3, k / PER));
  }
  // Cumulative arc length per sample, plus a tangent angle per sample.
  const cum = [0];
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1], b = pts[i % pts.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[pts.length];
  const angles = pts.map((_, i) => {
    const a = pts[(i - 1 + pts.length) % pts.length];
    const b = pts[(i + 1) % pts.length];
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  });
  // Curvature per sample (how sharply the road bends here), for AI braking
  // and for painting red/white kerbs on the corners.
  const curve = pts.map((_, i) => {
    const a = angles[(i - 6 + pts.length) % pts.length];
    const b = angles[(i + 6) % pts.length];
    let d = b - a;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  });
  return { pts, cum, length, angles, curve };
}

export const track = buildCentreline();
export const TRACK_LENGTH = track.length;

// Start/finish sits on the beach straight at sample 0; the grid forms behind it.
export const START_INDEX = 0;

// Lap checkpoints: fractions of the lap a car must pass in order before the
// start line counts as a lap. Guards against shortcutting across the infield.
export const CHECKPOINTS = [0.25, 0.5, 0.75];

// Boost pads: two short cyan strips on the straights, placed by arc fraction.
export const BOOST_PADS = [
  { s: 0.13, len: 90 },
  { s: 0.62, len: 90 },
];

// A racing line: the centreline eased toward the inside of each bend, which
// the AI follows and the minimap hints at. Inside = sign of curvature.
function buildRacingLine() {
  const { pts, curve } = track;
  return pts.map((p, i) => {
    const a = track.angles[i];
    const nx = -Math.sin(a), ny = Math.cos(a); // left normal
    const off = Math.max(-26, Math.min(26, -curve[i] * 260));
    return [p[0] + nx * off, p[1] + ny * off];
  });
}
export const racingLine = buildRacingLine();

/** Nearest centreline sample to (x, y). Coarse-to-fine: stride 8, then refine. */
export function nearestSample(x, y) {
  const { pts } = track;
  let best = 0, bestD = Infinity;
  for (let i = 0; i < pts.length; i += 8) {
    const dx = pts[i][0] - x, dy = pts[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  for (let k = -8; k <= 8; k++) {
    const i = (best + k + pts.length) % pts.length;
    const dx = pts[i][0] - x, dy = pts[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/** Signed lateral offset from the centreline and arc position of (x, y). */
export function roadInfo(x, y) {
  const i = nearestSample(x, y);
  const p = track.pts[i];
  const a = track.angles[i];
  const dx = x - p[0], dy = y - p[1];
  const lateral = -dx * Math.sin(a) + dy * Math.cos(a);
  const along = dx * Math.cos(a) + dy * Math.sin(a);
  return { index: i, s: track.cum[i] + along, lateral, dist: Math.abs(lateral) };
}

/** Is (x, y) on the asphalt (with a small shoulder)? */
export function onRoad(x, y) {
  return roadInfo(x, y).dist <= ROAD_HALF + 6;
}

/** Is (x, y) on a boost pad? Returns the pad or null. */
export function boostPadAt(x, y) {
  const info = roadInfo(x, y);
  const s = ((info.s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  if (info.dist > ROAD_HALF) return null;
  for (const pad of BOOST_PADS) {
    const ps = pad.s * TRACK_LENGTH;
    const d = ((s - ps + TRACK_LENGTH) % TRACK_LENGTH);
    if (d < pad.len) return pad;
  }
  return null;
}

/** Point on the centreline at arc distance s (wrapped), plus its angle. */
export function pointAt(s, lateral = 0) {
  const wrapped = ((s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  // Binary search the cumulative table.
  let lo = 0, hi = track.cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid] <= wrapped) lo = mid; else hi = mid;
  }
  const i = lo % track.pts.length;
  const p = track.pts[i];
  const a = track.angles[i];
  return {
    x: p[0] + -Math.sin(a) * lateral,
    y: p[1] + Math.cos(a) * lateral,
    angle: a,
  };
}

/** Curvature a short way ahead of arc position s (for AI braking). */
export function curvatureAhead(s, lookAhead) {
  const i = nearestIndexAt(s + lookAhead);
  return track.curve[i];
}

function nearestIndexAt(s) {
  const wrapped = ((s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  let lo = 0, hi = track.cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid] <= wrapped) lo = mid; else hi = mid;
  }
  return lo % track.pts.length;
}
