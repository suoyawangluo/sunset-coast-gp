// render.js — everything Sunset Coast GP draws: the island, the sea and the
// beach, the asphalt with kerbs and the checkered start line, boost pads,
// palm trees, the four cars with distinct silhouettes, skid smoke, speed
// lines, and the HUD (lap, speed, position, time, minimap). All drawing is
// canvas 2D, no images, so the game has no assets to load.

import { BOOST_PADS, ROAD_HALF, TRACK_LENGTH, WORLD_H, WORLD_W, pointAt, track } from './track.js';
import { CAR_LENGTH, CAR_WIDTH } from './car.js';
import { buttonRects } from './input.js';

const VIEW_W = 1280;
const VIEW_H = 720;

// ---- pre-rendered ground -------------------------------------------------
// The island ground (grass, beach, sea) is painted once to an offscreen
// canvas: per-frame we only blit the visible window of it.

function makeGround() {
  const c = document.createElement('canvas');
  c.width = WORLD_W;
  c.height = WORLD_H;
  const g = c.getContext('2d');

  // Sea around the island.
  const sea = g.createLinearGradient(0, 0, WORLD_W, WORLD_H);
  sea.addColorStop(0, '#1d7fb8');
  sea.addColorStop(0.5, '#1570a8');
  sea.addColorStop(1, '#0f5f92');
  g.fillStyle = sea;
  g.fillRect(0, 0, WORLD_W, WORLD_H);
  // Gentle waves.
  g.strokeStyle = 'rgba(255,255,255,0.10)';
  g.lineWidth = 3;
  for (let i = 0; i < 46; i++) {
    const y = (i * 97) % WORLD_H;
    const x = (i * 173) % WORLD_W;
    g.beginPath();
    g.arc(x, y, 26 + (i % 5) * 8, 0.2, 2.4);
    g.stroke();
  }

  // Island: a big rounded landmass the track loops around.
  g.fillStyle = '#e8cf9a'; // beach ring
  roundRect(g, 60, 110, WORLD_W - 120, WORLD_H - 220, 260);
  g.fill();
  g.fillStyle = '#57a34a'; // grass
  roundRect(g, 130, 180, WORLD_W - 260, WORLD_H - 360, 220);
  g.fill();

  // Grass mottling: deterministic speckles so the island reads at a glance.
  let seed = 1234567;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) {
    const x = 130 + rnd() * (WORLD_W - 260);
    const y = 180 + rnd() * (WORLD_H - 360);
    g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)';
    g.beginPath();
    g.arc(x, y, 6 + rnd() * 22, 0, Math.PI * 2);
    g.fill();
  }

  // A little lake in the infield, so the middle of the map is not empty.
  g.fillStyle = '#2fa3c9';
  g.beginPath();
  g.ellipse(1750, 1050, 260, 150, -0.35, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.beginPath();
  g.ellipse(1700, 1010, 150, 70, -0.35, 0, Math.PI * 2);
  g.fill();

  return c;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

let groundCanvas = null;
export function ground() {
  if (!groundCanvas) groundCanvas = makeGround();
  return groundCanvas;
}

// ---- trees ---------------------------------------------------------------
// Palm positions are fixed (seeded), kept off the asphalt.

const TREES = (() => {
  let seed = 987654321;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out = [];
  for (let i = 0; i < 130; i++) {
    const x = 150 + rnd() * (WORLD_W - 300);
    const y = 200 + rnd() * (WORLD_H - 400);
    out.push({ x, y, s: 0.8 + rnd() * 0.5, hue: rnd() });
  }
  return out;
})();

function drawTree(g, t) {
  g.save();
  g.translate(t.x, t.y);
  g.scale(t.s, t.s);
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.beginPath();
  g.ellipse(4, 6, 16, 7, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#7a5230';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(3, -14);
  g.stroke();
  g.fillStyle = t.hue < 0.5 ? '#2f9e44' : '#3cb34f';
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.4;
    g.beginPath();
    g.ellipse(Math.cos(a) * 11, -14 + Math.sin(a) * 7, 12, 5, a, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

// ---- the track -----------------------------------------------------------

function drawTrack(g, cam) {
  const { pts, angles, curve } = track;
  const n = pts.length;

  // Asphalt: one wide stroke along the centreline.
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  pts.forEach((p, i) => (i === 0 ? g.moveTo(p[0], p[1]) : g.lineTo(p[0], p[1])));
  g.closePath();
  g.strokeStyle = '#3a3f4a';
  g.lineWidth = ROAD_HALF * 2;
  g.stroke();
  // Inner asphalt tone.
  g.strokeStyle = '#414654';
  g.lineWidth = ROAD_HALF * 2 - 16;
  g.stroke();

  // Edge lines.
  g.strokeStyle = '#f5f0dc';
  g.lineWidth = 3;
  for (const side of [-1, 1]) {
    g.beginPath();
    pts.forEach((p, i) => {
      const a = angles[i];
      const x = p[0] + -Math.sin(a) * ROAD_HALF * side;
      const y = p[1] + Math.cos(a) * ROAD_HALF * side;
      i === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
    });
    g.closePath();
    g.stroke();
  }

  // Centre dashes.
  g.strokeStyle = 'rgba(245,240,220,0.75)';
  g.lineWidth = 4;
  g.setLineDash([26, 34]);
  g.beginPath();
  pts.forEach((p, i) => (i === 0 ? g.moveTo(p[0], p[1]) : g.lineTo(p[0], p[1])));
  g.closePath();
  g.stroke();
  g.setLineDash([]);

  // Kerbs on the corners: red/white blocks where the road bends.
  for (let i = 0; i < n; i += 3) {
    if (Math.abs(curve[i]) < 0.045) continue;
    const a = angles[i];
    const p = pts[i];
    const side = curve[i] > 0 ? 1 : -1; // outside of the bend
    const x = p[0] + -Math.sin(a) * (ROAD_HALF - 2) * side;
    const y = p[1] + Math.cos(a) * (ROAD_HALF - 2) * side;
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = (Math.floor(i / 3) % 2 === 0) ? '#e63946' : '#f5f0dc';
    g.fillRect(-7, -7, 14, 14);
    g.restore();
  }

  // Boost pads: cyan chevrons on the straights.
  for (const pad of BOOST_PADS) {
    const s0 = pad.s * TRACK_LENGTH;
    for (let d = 0; d < pad.len; d += 22) {
      const p = pointAt(s0 + d, 0);
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.angle);
      g.fillStyle = 'rgba(64,224,255,0.85)';
      g.beginPath();
      g.moveTo(-8, -26);
      g.lineTo(8, 0);
      g.lineTo(-8, 26);
      g.lineTo(-2, 0);
      g.closePath();
      g.fill();
      g.restore();
    }
  }

  // Start/finish: a checkered band across the road at sample 0.
  const p0 = pts[0];
  const a0 = angles[0];
  g.save();
  g.translate(p0[0], p0[1]);
  g.rotate(a0);
  for (let r = -2; r < 2; r++) {
    for (let cI = -4; cI < 4; cI++) {
      g.fillStyle = (r + cI) % 2 === 0 ? '#111111' : '#f8f8f8';
      g.fillRect(r * 9, cI * 14.5, 9, 14.5);
    }
  }
  g.restore();
}

// ---- cars ----------------------------------------------------------------

export function drawCar(g, car, isPlayer) {
  g.save();
  g.translate(car.x, car.y);
  // Soft shadow, offset down-right.
  g.fillStyle = 'rgba(0,0,0,0.30)';
  roundRectPath(g, -CAR_LENGTH / 2 + 4, -CAR_WIDTH / 2 + 5, CAR_LENGTH, CAR_WIDTH, 8);
  g.fill();
  g.rotate(car.angle);
  if (car.boosting) {
    // Boost flame behind the car.
    g.fillStyle = 'rgba(64,224,255,0.9)';
    g.beginPath();
    g.moveTo(-CAR_LENGTH / 2, -8);
    g.lineTo(-CAR_LENGTH / 2 - 26 - Math.random() * 10, 0);
    g.lineTo(-CAR_LENGTH / 2, 8);
    g.closePath();
    g.fill();
  }
  // Body: a rounded rectangle with a nose, a spoiler and a cabin.
  g.fillStyle = car.tuning.dark;
  roundRectPath(g, -CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 8);
  g.fill();
  g.fillStyle = car.tuning.color;
  roundRectPath(g, -CAR_LENGTH / 2 + 2, -CAR_WIDTH / 2 + 2, CAR_LENGTH - 4, CAR_WIDTH - 4, 7);
  g.fill();
  // Nose stripe.
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.fillRect(CAR_LENGTH / 2 - 12, -CAR_WIDTH / 2 + 4, 6, CAR_WIDTH - 8);
  // Cabin / windshield.
  g.fillStyle = '#20242e';
  roundRectPath(g, -6, -CAR_WIDTH / 2 + 5, 16, CAR_WIDTH - 10, 4);
  g.fill();
  g.fillStyle = 'rgba(160,220,255,0.75)';
  roundRectPath(g, 6, -CAR_WIDTH / 2 + 7, 5, CAR_WIDTH - 14, 2);
  g.fill();
  // Spoiler.
  g.fillStyle = car.tuning.dark;
  g.fillRect(-CAR_LENGTH / 2 - 3, -CAR_WIDTH / 2 - 2, 5, CAR_WIDTH + 4);
  // Wheels.
  g.fillStyle = '#14161c';
  for (const [wx, wy] of [[12, -CAR_WIDTH / 2 - 1], [12, CAR_WIDTH / 2 - 3], [-13, -CAR_WIDTH / 2 - 1], [-13, CAR_WIDTH / 2 - 3]]) {
    g.fillRect(wx, wy, 10, 5);
  }
  // Player marker: a small arrow above the car, so the eye finds it.
  if (isPlayer) {
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(0, -CAR_WIDTH / 2 - 16);
    g.lineTo(-7, -CAR_WIDTH / 2 - 26);
    g.lineTo(7, -CAR_WIDTH / 2 - 26);
    g.closePath();
    g.fill();
  }
  g.restore();
}

function roundRectPath(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// ---- particles -----------------------------------------------------------

export function drawParticles(g, particles) {
  for (const p of particles) {
    const a = Math.max(0, p.life / p.maxLife);
    if (p.kind === 'smoke') {
      g.fillStyle = `rgba(235,235,235,${0.5 * a})`;
      g.beginPath();
      g.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2);
      g.fill();
    } else if (p.kind === 'dust') {
      g.fillStyle = `rgba(210,190,150,${0.55 * a})`;
      g.beginPath();
      g.arc(p.x, p.y, p.size * (1.4 - a * 0.4), 0, Math.PI * 2);
      g.fill();
    } else if (p.kind === 'spark') {
      g.fillStyle = `rgba(64,224,255,${a})`;
      g.beginPath();
      g.arc(p.x, p.y, p.size * a + 1, 0, Math.PI * 2);
      g.fill();
    } else if (p.kind === 'confetti') {
      g.fillStyle = p.color;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.fillRect(-4, -2, 8, 4);
      g.restore();
    }
  }
}

// ---- the frame -----------------------------------------------------------

export function drawFrame(ctx, state) {
  const { cam, player, phase } = state;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);

  // The menu has no cars on track yet: orbit the island slowly behind the
  // title screen instead of following a player that does not exist.
  if (phase === 'menu') {
    const t = Date.now() / 1000;
    const cx = 1750 + Math.cos(t * 0.07) * 650;
    const cy = 1075 + Math.sin(t * 0.07) * 380;
    drawWorld(ctx, cx, cy, 0.5, state);
    drawMenu(ctx, state);
    return;
  }

  // Camera: world -> screen. Zoom out slightly at speed for a sense of pace.
  const speedNorm = Math.min(1, Math.abs(player.speed) / 700);
  const zoom = 0.86 - speedNorm * 0.10;
  drawWorld(ctx, cam.x, cam.y, zoom, state);

  // Speed lines at the screen edges when flat out.
  if (speedNorm > 0.82 && phase === 'race') {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const y = ((i * 173 + Date.now() / 3) % 820) - 50;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(46 + speedNorm * 60, y);
      ctx.moveTo(VIEW_W, y + 40);
      ctx.lineTo(VIEW_W - 46 - speedNorm * 60, y + 40);
      ctx.stroke();
    }
  }

  drawHud(ctx, state);
  if (phase === 'countdown') drawCountdown(ctx, state);
  if (phase === 'finish') drawResults(ctx, state);
  if (phase === 'race' || phase === 'countdown') drawTouchButtons(ctx);
}

/** The world itself (ground, track, trees, cars, particles) at a camera. */
function drawWorld(ctx, camX, camY, zoom, state) {
  const { cars, player, particles } = state;
  ctx.save();
  ctx.scale(zoom, zoom);
  ctx.translate(-camX + VIEW_W / 2 / zoom, -camY + VIEW_H / 2 / zoom);

  // Ground, track, trees (only those near the camera), cars, particles.
  ctx.drawImage(ground(), 0, 0);
  drawTrack(ctx);
  for (const t of TREES) {
    if (Math.abs(t.x - camX) < 1100 && Math.abs(t.y - camY) < 850) drawTree(ctx, t);
  }
  // Cars sorted so the player draws on top when overlapped.
  if (cars.length > 0) {
    const sorted = [...cars].sort((a, b) => (a === player ? 1 : 0) - (b === player ? 1 : 0));
    for (const car of sorted) drawCar(ctx, car, car === player);
  }
  drawParticles(ctx, particles);

  ctx.restore();
}

// ---- HUD -----------------------------------------------------------------

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,14,24,0.72)';
  roundRectPath(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function fmtTime(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const t = Math.floor(ms % 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(t).padStart(3, '0')}`;
}

function kmh(speed) {
  return Math.round(Math.abs(speed) * 0.32);
}

function drawHud(ctx, state) {
  const { player, cars, raceTime, positions } = state;
  ctx.textBaseline = 'alphabetic';

  // Top-left: lap + position.
  panel(ctx, 18, 16, 250, 92);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('LAP', 34, 42);
  ctx.font = '800 34px system-ui, sans-serif';
  ctx.fillText(`${Math.min(player.lap, 3)} / 3`, 34, 80);
  const pos = positions.indexOf(player) + 1;
  ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillStyle = pos === 1 ? '#ffd23e' : '#ffffff';
  ctx.fillText(`${pos}${['st', 'nd', 'rd', 'th'][pos - 1] || 'th'}`, 168, 82);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('POSITION', 168, 42);

  // Top-centre: race time + best lap.
  panel(ctx, VIEW_W / 2 - 150, 16, 300, 64);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 26px system-ui, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(fmtTime(raceTime), VIEW_W / 2, 48);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText(`BEST LAP  ${fmtTime(player.bestLap)}`, VIEW_W / 2, 68);
  ctx.textAlign = 'left';

  // Bottom-right: big speed readout, above the touch buttons.
  panel(ctx, VIEW_W - 218, VIEW_H - 216, 200, 92);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(kmh(player.speed)), VIEW_W - 66, VIEW_H - 150);
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = '#9fb2c8';
  ctx.fillText('km/h', VIEW_W - 30, VIEW_H - 150);
  ctx.textAlign = 'left';
  if (player.boosting) {
    ctx.fillStyle = '#40e0ff';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText('BOOST!', VIEW_W - 200, VIEW_H - 190);
  }
  if (player.wrongWay) {
    ctx.fillStyle = '#ff5a5a';
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WRONG WAY!', VIEW_W / 2, 140);
    ctx.textAlign = 'left';
  }

  drawMinimap(ctx, state);
}

function drawMinimap(ctx, state) {
  const { cars, player } = state;
  const mw = 190, mh = 116;
  const x0 = VIEW_W - mw - 18, y0 = 128;
  panel(ctx, x0, y0, mw, mh);
  const sx = (mw - 24) / WORLD_W;
  const sy = (mh - 24) / WORLD_H;
  ctx.save();
  ctx.translate(x0 + 12, y0 + 12);
  ctx.strokeStyle = '#e8e4d8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  track.pts.forEach((p, i) => {
    const x = p[0] * sx, y = p[1] * sy;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.stroke();
  for (const car of cars) {
    ctx.fillStyle = car === player ? '#ffffff' : car.tuning.color;
    ctx.beginPath();
    ctx.arc(car.x * sx, car.y * sy, car === player ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car === player) {
      ctx.strokeStyle = '#ff7a1a';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawTouchButtons(ctx) {
  const rects = buttonRects(VIEW_W, VIEW_H);
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const [name, r] of Object.entries(rects)) {
    ctx.fillStyle = 'rgba(10,14,24,0.5)';
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    const label = { left: '◀', right: '▶', up: '▲', down: '▼', drift: 'DRIFT' }[name];
    ctx.font = name === 'drift' ? '800 13px system-ui, sans-serif' : '800 22px system-ui, sans-serif';
    ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + (name === 'drift' ? 5 : 8));
  }
  ctx.textAlign = 'left';
}

// ---- screens -------------------------------------------------------------

function drawMenu(ctx, state) {
  ctx.fillStyle = 'rgba(8,12,22,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = '800 64px system-ui, sans-serif';
  ctx.fillText('SUNSET COAST GP', VIEW_W / 2, 190);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 24px system-ui, sans-serif';
  ctx.fillText('Three laps around the island. Brake early, drift the hairpin,', VIEW_W / 2, 228);
  ctx.fillText('ride the boost pads — and beat Mara, Vex and Pip.', VIEW_W / 2, 260);

  // Car select: three cars, three ways to drive.
  const cars = state.carChoices;
  cars.forEach((c, i) => {
    const x = VIEW_W / 2 - 330 + i * 330;
    const y = 330;
    const sel = i === state.selectedCar;
    ctx.fillStyle = sel ? 'rgba(255,210,62,0.22)' : 'rgba(10,14,24,0.6)';
    roundRectPath(ctx, x - 140, y - 70, 280, 190, 16);
    ctx.fill();
    ctx.strokeStyle = sel ? '#ffd23e' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = sel ? 3 : 1.5;
    ctx.stroke();
    // Car silhouette, drawn large.
    ctx.save();
    ctx.translate(x, y + 10);
    ctx.fillStyle = c.dark;
    roundRectPath(ctx, -70, -18, 140, 36, 12);
    ctx.fill();
    ctx.fillStyle = c.color;
    roundRectPath(ctx, -67, -15, 134, 30, 10);
    ctx.fill();
    ctx.fillStyle = '#20242e';
    roundRectPath(ctx, -10, -10, 34, 20, 5);
    ctx.fill();
    ctx.fillStyle = '#14161c';
    for (const [wx, wy] of [[36, -19], [36, 14], [-40, -19], [-40, 14]]) ctx.fillRect(wx, wy, 16, 6);
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 26px system-ui, sans-serif';
    ctx.fillText(c.name, x, y + 72);
    ctx.fillStyle = '#9fb2c8';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText(c.desc, x, y + 98);
  });

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText('← → choose car    ENTER / click to race', VIEW_W / 2, 590);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText('Arrows / WASD drive · SPACE drift · R restart · M mute', VIEW_W / 2, 624);
  ctx.textAlign = 'left';
}

function drawCountdown(ctx, state) {
  const n = state.countdownValue;
  ctx.textAlign = 'center';
  // Three lights.
  for (let i = 0; i < 3; i++) {
    const lit = n <= 3 - i || n === 0;
    ctx.fillStyle = lit ? '#ff3b30' : '#3a3f4a';
    ctx.beginPath();
    ctx.arc(VIEW_W / 2 - 70 + i * 70, 150, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.font = '800 110px system-ui, sans-serif';
  if (n > 0) {
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(n), VIEW_W / 2, 330);
  } else {
    ctx.fillStyle = '#37e08b';
    ctx.fillText('GO!', VIEW_W / 2, 330);
  }
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Hold UP to launch — don’t spin the wheels on the sand.', VIEW_W / 2, 390);
  ctx.textAlign = 'left';
}

function drawResults(ctx, state) {
  ctx.fillStyle = 'rgba(8,12,22,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  const pos = state.positions.indexOf(state.player) + 1;
  ctx.fillStyle = pos === 1 ? '#ffd23e' : '#ffffff';
  ctx.font = '800 58px system-ui, sans-serif';
  ctx.fillText(pos === 1 ? '🏆 YOU WIN THE COAST GP!' : `FINISHED ${pos}${['st', 'nd', 'rd', 'th'][pos - 1] || 'th'}`, VIEW_W / 2, 150);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText(`Total time  ${fmtTime(state.player.finishTime || state.raceTime)}      Best lap  ${fmtTime(state.player.bestLap)}`, VIEW_W / 2, 196);

  // Results table.
  const rows = state.positions;
  const x0 = VIEW_W / 2 - 260;
  rows.forEach((car, i) => {
    const y = 250 + i * 62;
    ctx.fillStyle = car === state.player ? 'rgba(255,210,62,0.18)' : 'rgba(10,14,24,0.6)';
    roundRectPath(ctx, x0, y - 34, 520, 52, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}`, x0 + 22, y);
    ctx.fillStyle = car.tuning.color;
    ctx.beginPath();
    ctx.arc(x0 + 78, y - 8, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(car === state.player ? 'YOU' : car.driverName, x0 + 104, y);
    ctx.textAlign = 'right';
    ctx.fillText(fmtTime(car.finishTime || state.raceTime), x0 + 500, y);
    ctx.textAlign = 'center';
  });
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('Press R or ENTER to race again', VIEW_W / 2, 560);
  ctx.textAlign = 'left';
}
