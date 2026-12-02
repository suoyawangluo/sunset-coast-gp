// main.js — Sunset Coast GP's entrypoint: the game loop, the canvas, mouse
// and touch handling, and the deterministic shot mode the screenshots use
// (?shot=start|battle|drift|finish stages a moment, runs a fixed number of
// identical steps, then sets window.__shotReady for the screenshot tool).

import { makeGame, stageShot, startRace, stepGame, handleKey } from './game.js';
import { makeInput, buttonRects, hitButton } from './input.js';
import { drawFrame } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = makeInput();
const game = makeGame();

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

// Mouse: pick a car on the menu, press the on-screen drive buttons in race.
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * (canvas.width / r.width),
    y: (e.clientY - r.top) * (canvas.height / r.height),
  };
}

canvas.addEventListener('mousedown', (e) => {
  const p = canvasPos(e);
  if (game.phase === 'menu') {
    // Car select cards.
    game.carChoices.forEach((_, i) => {
      const x = 640 - 330 + i * 330;
      if (p.x >= x - 140 && p.x <= x + 140 && p.y >= 260 && p.y <= 450) {
        game.selectedCar = i;
      }
    });
    if (p.y > 540 && p.y < 640) startRace(game);
    return;
  }
  if (game.phase === 'race' || game.phase === 'countdown') {
    const name = hitButton(buttonRects(1280, 720), p.x, p.y);
    if (name) input.buttons[name] = true;
  }
  if (game.phase === 'finish') {
    if (p.y > 520) game.phase = 'menu';
  }
});
window.addEventListener('mouseup', () => {
  for (const k of Object.keys(input.buttons)) input.buttons[k] = false;
});
window.addEventListener('keydown', (e) => {
  handleKey(game, e.code);
  if (game.phase === 'menu' && (e.code === 'Enter' || e.code === 'NumpadEnter')) {
    // startRace is also triggered from stepGame; guard double-start.
    if (game.phase === 'menu') startRace(game);
  }
  if (game.phase === 'finish' && e.code === 'KeyR') game.phase = 'menu';
});

// ---- the loop ------------------------------------------------------------
// Fixed-step simulation (1/60 s) with an accumulator, so the game plays the
// same on any display and shot mode can run an exact number of steps.
const STEP = 1 / 60;
let last = performance.now();
let acc = 0;

function frame(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.1) dt = 0.1;
  acc += dt;
  let n = 0;
  while (acc >= STEP && n < 5) {
    stepGame(game, input, STEP);
    acc -= STEP;
    n++;
  }
  drawFrame(ctx, game);
  if (!shot) requestAnimationFrame(frame);
}

// ---- shot mode -----------------------------------------------------------
if (shot && ['start', 'battle', 'drift', 'finish'].includes(shot)) {
  window.__shotReady = false;
  stageShot(game, shot);
  // Run a fixed number of identical live steps per shot so smoke, boost
  // flames and the camera settle, then render once and stop. Deterministic:
  // the same shot always produces the same frame. The start shot runs fewer
  // steps so the cars are still launching off the line.
  const shotSteps = { start: 25, battle: 45, drift: 45, finish: 30 }[shot] ?? 45;
  const drive = { up: true, down: false, left: shot === 'drift', right: false, drift: shot === 'drift' };
  const shotInput = {
    drive: () => drive,
    pressed: () => false,
    anyKey: () => false,
  };
  for (let i = 0; i < shotSteps; i++) stepGame(game, shotInput, STEP);
  drawFrame(ctx, game);
  window.__shotReady = true;
} else {
  requestAnimationFrame(frame);
}
