// game.js — Sunset Coast GP's race: the state machine (menu, countdown,
// race, finish), lap and position tracking, the camera, particles, and the
// deterministic shot staging the screenshots are taken from.

import { CHECKPOINTS, TRACK_LENGTH, pointAt } from './track.js';
import { CAR_LENGTH, makeCar, separateCars, stepCar, TUNINGS } from './car.js';
import { RIVALS, driveRival, mulberry32 } from './opponents.js';
import { beepBoost, beepCount, beepFinish, ensureAudio, toggleMute, updateAudio } from './audio.js';

export const TOTAL_LAPS = 3;

export const CAR_CHOICES = [
  { ...TUNINGS.comet, desc: 'Balanced · quick everywhere' },
  { ...TUNINGS.falcon, desc: 'Top speed · loose in corners' },
  { ...TUNINGS.turtle, desc: 'Grippy · launches off the line' },
];

export function makeGame() {
  return {
    phase: 'menu',           // menu | countdown | race | finish
    selectedCar: 0,
    carChoices: CAR_CHOICES,
    cars: [],
    player: null,
    rivals: [],
    raceTime: 0,
    countdownT: 0,
    countdownValue: 3,
    lastBeep: 4,
    positions: [],
    cam: { x: 0, y: 0 },
    particles: [],
    rng: mulberry32(20261202),
    shot: null,              // 'start' | 'battle' | 'drift' | 'finish' | null
    shotDone: false,
    finishT: 0,
  };
}

/** Place the four cars on the grid behind the start line, two by two. Each
 *  rival drives its own colour and skill, so the field reads at a glance. */
function rivalTuning(rival) {
  return {
    name: rival.name,
    topSpeed: 600 + rival.skill * 55,
    accel: 380 + rival.aggression * 60,
    grip: 3.0 + rival.aggression * 0.4,
    color: rival.color,
    dark: rival.dark,
  };
}

function gridCars(game) {
  const choice = game.carChoices[game.selectedCar];
  const cars = [];
  const grid = [
    { s: -30, lat: -30, tuning: choice, player: true },
    { s: -30, lat: 30, tuning: rivalTuning(RIVALS[0]), rival: RIVALS[0] },
    { s: -95, lat: -30, tuning: rivalTuning(RIVALS[1]), rival: RIVALS[1] },
    { s: -95, lat: 30, tuning: rivalTuning(RIVALS[2]), rival: RIVALS[2] },
  ];
  for (const slot of grid) {
    const p = pointAt(slot.s, slot.lat);
    const car = makeCar(slot.tuning, p.x, p.y, p.angle);
    car.lastS = ((slot.s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
    car.progress = slot.s;
    car.driverName = slot.player ? 'YOU' : slot.rival.name;
    car.rival = slot.rival ?? null;
    car.isPlayer = !!slot.player;
    cars.push(car);
    if (slot.player) game.player = car;
  }
  game.cars = cars;
  game.positions = [...cars];
  const start = pointAt(0, 0);
  game.cam = { x: start.x, y: start.y };
  return cars;
}

export function startRace(game) {
  gridCars(game);
  game.raceTime = 0;
  game.phase = 'countdown';
  game.countdownT = 0;
  game.countdownValue = 3;
  game.lastBeep = 4;
  game.particles = [];
  ensureAudio();
}

function lapCheck(car, game) {
  // Checkpoints in order, then the start line closes the lap.
  const s = ((car.lastS % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  const cp = CHECKPOINTS[car.nextCheckpoint];
  if (cp !== undefined && car.progress >= cp * TRACK_LENGTH + (car.lap - 1) * TRACK_LENGTH) {
    car.nextCheckpoint++;
  }
  if (car.nextCheckpoint >= CHECKPOINTS.length && car.progress >= car.lap * TRACK_LENGTH) {
    const lapMs = game.raceTime - car.lapStart;
    car.lapTimes.push(lapMs);
    if (!car.bestLap || lapMs < car.bestLap) car.bestLap = lapMs;
    car.lap++;
    car.nextCheckpoint = 0;
    car.lapStart = game.raceTime;
    if (car.lap > TOTAL_LAPS && !car.finished) {
      car.finished = true;
      car.finishTime = game.raceTime;
      if (car.isPlayer) {
        beepFinish();
        game.phase = 'finish';
        game.finishT = 0;
        confetti(game);
      }
    }
  }
}

function confetti(game) {
  const colors = ['#ffd23e', '#ff7a1a', '#19c2e6', '#37e08b', '#b06bff'];
  for (let i = 0; i < 160; i++) {
    game.particles.push({
      kind: 'confetti',
      x: game.cam.x + (game.rng() - 0.5) * 900,
      y: game.cam.y + (game.rng() - 0.5) * 500 - 200,
      vx: (game.rng() - 0.5) * 60,
      vy: 40 + game.rng() * 90,
      rot: game.rng() * Math.PI,
      vr: (game.rng() - 0.5) * 6,
      size: 5,
      life: 2.5 + game.rng(),
      maxLife: 3.5,
      color: colors[i % colors.length],
    });
  }
}

function spawnParticles(game, car, events) {
  const back = {
    x: car.x - Math.cos(car.angle) * (CAR_LENGTH / 2),
    y: car.y - Math.sin(car.angle) * (CAR_LENGTH / 2),
  };
  if (events.smoked) {
    for (let i = 0; i < 2; i++) {
      game.particles.push({
        kind: 'smoke', x: back.x + (game.rng() - 0.5) * 14, y: back.y + (game.rng() - 0.5) * 14,
        vx: (game.rng() - 0.5) * 20, vy: (game.rng() - 0.5) * 20,
        size: 9 + game.rng() * 7, life: 0.7, maxLife: 0.7,
      });
    }
  }
  if (car.offRoad && Math.abs(car.speed) > 120) {
    game.particles.push({
      kind: 'dust', x: back.x, y: back.y,
      vx: (game.rng() - 0.5) * 30, vy: (game.rng() - 0.5) * 30,
      size: 7 + game.rng() * 6, life: 0.5, maxLife: 0.5,
    });
  }
  if (events.boosted) {
    for (let i = 0; i < 10; i++) {
      game.particles.push({
        kind: 'spark', x: back.x + (game.rng() - 0.5) * 20, y: back.y + (game.rng() - 0.5) * 20,
        vx: -Math.cos(car.angle) * 120 + (game.rng() - 0.5) * 60,
        vy: -Math.sin(car.angle) * 120 + (game.rng() - 0.5) * 60,
        size: 3 + game.rng() * 3, life: 0.4, maxLife: 0.4,
      });
    }
    if (car.isPlayer) beepBoost();
  }
}

function stepParticles(game, dt) {
  for (const p of game.particles) {
    p.life -= dt;
    p.x += (p.vx ?? 0) * dt;
    p.y += (p.vy ?? 0) * dt;
    if (p.rot !== undefined) p.rot += p.vr * dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  if (game.particles.length > 400) game.particles.splice(0, game.particles.length - 400);
}

function updatePositions(game) {
  game.positions = [...game.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
}

function updateCamera(game, dt) {
  const p = game.player;
  const look = 90;
  const tx = p.x + Math.cos(p.angle) * look;
  const ty = p.y + Math.sin(p.angle) * look;
  const k = Math.min(1, dt * 4.5);
  game.cam.x += (tx - game.cam.x) * k;
  game.cam.y += (ty - game.cam.y) * k;
}

/** One fixed step of the race simulation. */
export function stepGame(game, input, dt) {
  if (game.phase === 'menu') {
    if (input.pressed('ArrowLeft') || input.pressed('KeyA')) {
      game.selectedCar = (game.selectedCar + 2) % 3;
    }
    if (input.pressed('ArrowRight') || input.pressed('KeyD')) {
      game.selectedCar = (game.selectedCar + 1) % 3;
    }
    if (input.pressed('Enter') || input.pressed('NumpadEnter')) startRace(game);
    return;
  }

  if (game.phase === 'countdown') {
    game.countdownT += dt;
    const v = 3 - Math.floor(game.countdownT / 0.8);
    game.countdownValue = Math.max(0, v);
    if (game.countdownValue !== game.lastBeep) {
      game.lastBeep = game.countdownValue;
      beepCount(game.countdownValue === 0);
    }
    if (game.countdownT >= 2.4) {
      game.phase = 'race';
      game.raceTime = 0;
      for (const car of game.cars) car.lapStart = 0;
    }
    updateCamera(game, dt);
    return;
  }

  if (game.phase === 'race') {
    game.raceTime += dt * 1000;
    const leaderProgress = Math.max(...game.cars.map((c) => c.progress));

    // Player.
    const events = stepCar(game.player, input.drive(), dt);
    spawnParticles(game, game.player, events);
    lapCheck(game.player, game);

    // Rivals.
    for (const car of game.cars) {
      if (car.isPlayer || car.finished) continue;
      const ri = driveRival(car, car.rival, dt, leaderProgress, game.rng);
      const ev = stepCar(car, ri, dt);
      spawnParticles(game, car, ev);
      lapCheck(car, game);
    }

    // Gentle car-to-car bumps.
    for (let i = 0; i < game.cars.length; i++) {
      for (let j = i + 1; j < game.cars.length; j++) {
        separateCars(game.cars[i], game.cars[j]);
      }
    }

    updatePositions(game);
    updateCamera(game, dt);
    stepParticles(game, dt);
    updateAudio(game.player.speed, Math.abs(game.player.drift) > 60, true);

    // Everyone finished: wrap up shortly after the player.
    if (game.cars.every((c) => c.finished)) {
      game.phase = 'finish';
      game.finishT = 0;
    }
    return;
  }

  if (game.phase === 'finish') {
    game.finishT += dt;
    stepParticles(game, dt);
    updateCamera(game, dt);
    updateAudio(0, false, false);
    // The player has finished, but the rivals are still racing: keep their
    // cars running until they cross the line, so the results table shows
    // real times instead of the player's time for everyone.
    if (!game.cars.every((c) => c.finished)) {
      game.raceTime += dt * 1000;
      const leaderProgress = Math.max(...game.cars.map((c) => c.progress));
      for (const car of game.cars) {
        if (car.isPlayer || car.finished) continue;
        const ri = driveRival(car, car.rival, dt, leaderProgress, game.rng);
        const ev = stepCar(car, ri, dt);
        spawnParticles(game, car, ev);
        lapCheck(car, game);
      }
      for (let i = 0; i < game.cars.length; i++) {
        for (let j = i + 1; j < game.cars.length; j++) {
          separateCars(game.cars[i], game.cars[j]);
        }
      }
      updatePositions(game);
    }
    if (input.pressed('KeyR') || input.pressed('Enter')) {
      game.phase = 'menu';
    }
  }
}

export function handleKey(game, code) {
  if (code === 'KeyM') toggleMute();
  if (game.phase === 'race' && code === 'KeyR') startRace(game);
}

// ---- deterministic shot staging ------------------------------------------
// Screenshots are staged, not played live: each shot places the cars and the
// HUD at a moment that shows the game at its best, then the simulation runs
// a fixed number of identical steps so the frame is stable and repeatable.

export function stageShot(game, shot) {
  game.shot = shot;
  game.rng = mulberry32(20261202);
  if (shot === 'start') {
    game.selectedCar = 0;
    startRace(game);
    // Jump to the GO moment: countdown already run.
    game.phase = 'race';
    game.countdownValue = 0;
    game.raceTime = 0;
    for (const car of game.cars) {
      car.speed = 60;
      car.lapStart = 0;
    }
    game.particles = [];
  } else if (shot === 'battle') {
    game.selectedCar = 0;
    startRace(game);
    game.phase = 'race';
    game.raceTime = 68200;
    // Mid-race, lap 2, the four cars nose to tail on the beach straight.
    const spots = [
      { s: 0.115, lat: -18, speed: 590 },
      { s: 0.115, lat: 22, speed: 585 },
      { s: 0.108, lat: -24, speed: 580 },
      { s: 0.108, lat: 26, speed: 575 },
    ];
    game.cars.forEach((car, i) => {
      const spot = spots[i];
      const p = pointAt(spot.s * TRACK_LENGTH, spot.lat);
      car.x = p.x; car.y = p.y; car.angle = p.angle;
      car.speed = spot.speed;
      car.lap = 2;
      car.progress = (1 + spot.s) * TRACK_LENGTH;
      car.lastS = spot.s * TRACK_LENGTH;
      car.nextCheckpoint = 0;
      car.lapStart = 31200;
      car.bestLap = 34120;
    });
    game.player.raceTime = 68200;
  } else if (shot === 'drift') {
    game.selectedCar = 0;
    startRace(game);
    game.phase = 'race';
    game.raceTime = 95400;
    // The player drifting through the lighthouse hairpin, rivals chasing
    // at one car length apart so no two cars overlap in the frame.
    const spots = [
      { s: 0.44, lat: 12, speed: 380, drift: 130 },
      { s: 0.431, lat: -22, speed: 360, drift: 0 },
      { s: 0.422, lat: 24, speed: 350, drift: 0 },
      { s: 0.413, lat: -14, speed: 345, drift: 0 },
    ];
    game.cars.forEach((car, i) => {
      const spot = spots[i];
      const p = pointAt(spot.s * TRACK_LENGTH, spot.lat);
      car.x = p.x; car.y = p.y; car.angle = p.angle + (i === 0 ? 0.35 : 0);
      car.speed = spot.speed;
      car.drift = spot.drift;
      car.steer = i === 0 ? 1 : 0;
      car.lap = 2;
      car.progress = (1 + spot.s) * TRACK_LENGTH;
      car.lastS = spot.s * TRACK_LENGTH;
      car.nextCheckpoint = 1;
      car.lapStart = 61100;
      car.bestLap = 33870;
    });
    // Pre-seed a smoke trail behind the player.
    for (let i = 0; i < 26; i++) {
      game.particles.push({
        kind: 'smoke',
        x: game.player.x - Math.cos(game.player.angle) * (30 + i * 9) + (game.rng() - 0.5) * 22,
        y: game.player.y - Math.sin(game.player.angle) * (30 + i * 9) + (game.rng() - 0.5) * 22,
        vx: 0, vy: 0, size: 10 + game.rng() * 8,
        life: 0.7 - i * 0.02, maxLife: 0.7,
      });
    }
  } else if (shot === 'finish') {
    game.selectedCar = 0;
    startRace(game);
    game.phase = 'finish';
    game.raceTime = 104380;
    game.finishT = 0.5;
    const results = [
      { s: 0.995, speed: 620, finishTime: 103120 },
      { s: 0.985, speed: 600, finishTime: 104380 },
      { s: 0.97, speed: 590, finishTime: 105940 },
      { s: 0.96, speed: 580, finishTime: 107210 },
    ];
    game.cars.forEach((car, i) => {
      const r = results[i];
      const p = pointAt(r.s * TRACK_LENGTH, i % 2 === 0 ? -20 : 20);
      car.x = p.x; car.y = p.y; car.angle = p.angle;
      car.speed = r.speed;
      car.lap = 4;
      car.finished = true;
      car.finishTime = r.finishTime;
      car.progress = 3 * TRACK_LENGTH + r.s * TRACK_LENGTH;
      car.lastS = r.s * TRACK_LENGTH;
      car.bestLap = 33600 + i * 900;
      car.lapTimes = [34120, 33870, 33600 + i * 900];
    });
    game.positions = [...game.cars].sort((a, b) => a.finishTime - b.finishTime);
    confetti(game);
    // Camera on the player crossing the line.
    game.cam = { x: game.player.x, y: game.player.y };
  }
  updatePositions(game);
  updateCamera(game, 1);
}
