// car.js — arcade car physics for Sunset Coast GP. One model for the player
// and the AI: throttle, brake/reverse, steering that bites harder the slower
// you go, a handbrake drift that trades speed for rotation, off-road drag,
// boost pads, and a soft wall push that keeps cars on the island.

import { ROAD_HALF, TRACK_LENGTH, boostPadAt, onRoad, roadInfo } from './track.js';

export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;

/** Per-car tuning: three player cars play differently, AI drivers vary too. */
export const TUNINGS = {
  comet:   { name: 'Comet',  topSpeed: 640, accel: 430, grip: 3.4, color: '#ff7a1a', dark: '#c85a08' },
  falcon:  { name: 'Falcon', topSpeed: 690, accel: 370, grip: 2.9, color: '#ffd23e', dark: '#c9a100' },
  turtle:  { name: 'Turtle', topSpeed: 600, accel: 480, grip: 4.2, color: '#37e08b', dark: '#1d9e5c' },
};

export function makeCar(tuning, x, y, angle) {
  return {
    tuning,
    x, y, angle,
    speed: 0,            // px/s along the car's heading
    drift: 0,            // lateral slide velocity (px/s)
    steer: 0,            // smoothed steering input -1..1
    offRoad: false,
    boosting: false,
    boostTime: 0,
    smoke: 0,            // frames of tyre smoke to emit
    lap: 1,
    progress: 0,         // total arc distance raced (laps * length + s)
    lastS: 0,
    nextCheckpoint: 0,   // index into CHECKPOINTS
    finished: false,
    finishTime: 0,
    lapStart: 0,
    lapTimes: [],
    bestLap: 0,
    wrongWay: false,
  };
}

/**
 * Step one car. `input` is { up, down, left, right, drift } in -1..1 / bools.
 * `dt` is seconds. Returns events the game loop turns into particles/sound:
 * { smoked, boosted, offRoad }.
 */
export function stepCar(car, input, dt) {
  const t = car.tuning;
  const events = { smoked: false, boosted: false, offRoad: false };

  const wasOffRoad = car.offRoad;
  car.offRoad = !onRoad(car.x, car.y);
  if (car.offRoad) events.offRoad = true;

  // Top speed: lower off-road, higher while a boost pad is paying out.
  let top = t.topSpeed;
  if (car.offRoad) top *= 0.45;
  if (car.boostTime > 0) {
    car.boostTime -= dt;
    top *= 1.35;
    car.boosting = true;
  } else {
    car.boosting = false;
  }

  // Throttle / brake / reverse.
  if (input.up) car.speed += t.accel * dt * (car.speed < 0 ? 2.2 : 1);
  if (input.down) {
    if (car.speed > 30) car.speed -= 620 * dt;       // brake
    else car.speed -= 240 * dt;                      // reverse, capped below
  }
  if (!input.up && !input.down) {
    // Engine braking + rolling drag.
    car.speed -= car.speed * 0.55 * dt;
  }
  if (car.offRoad) car.speed -= car.speed * 0.9 * dt;
  if (car.speed > top) car.speed = Math.max(top, car.speed - 900 * dt);
  if (car.speed < -180) car.speed = -180;
  if (Math.abs(car.speed) < 4 && !input.up && !input.down) car.speed = 0;

  // Steering: smooth the input, then rotate. Grip decides how much of the
  // turn is a slide: holding drift at speed trades grip for rotation.
  const targetSteer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  car.steer += (targetSteer - car.steer) * Math.min(1, dt * 10);
  const speedFactor = Math.min(1, Math.abs(car.speed) / 220);
  const drifting = input.drift && Math.abs(car.speed) > 240;
  const turnRate = car.steer * (drifting ? 2.6 : 1.9) * speedFactor * (car.speed < 0 ? -1 : 1);
  car.angle += turnRate * dt * (drifting ? 1 : t.grip / 3.4);

  // Lateral slide: drift builds it, grip bleeds it away. Slide is what the
  // renderer draws as smoke and what the tyres scream about.
  const slideTarget = drifting ? car.steer * 150 : 0;
  car.drift += (slideTarget - car.drift) * Math.min(1, dt * (drifting ? 6 : 4.5));
  if (drifting && Math.abs(car.speed) > 260) {
    car.speed -= car.speed * 0.25 * dt; // drift costs speed, buys the corner
    car.smoke = 2;
    events.smoked = true;
  }

  // Integrate: forward along the heading plus the lateral slide.
  const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
  const lx = -fy, ly = fx;
  car.x += (fx * car.speed + lx * car.drift) * dt;
  car.y += (fy * car.speed + ly * car.drift) * dt;

  // Soft wall: the island's edge pushes the car back instead of stopping it.
  const info = roadInfo(car.x, car.y);
  if (info.dist > ROAD_HALF + 90) {
    const push = (info.dist - ROAD_HALF - 90) * 2.2;
    const nx = Math.sin(trackAngleAt(info.index));
    const ny = -Math.cos(trackAngleAt(info.index));
    const side = info.lateral > 0 ? 1 : -1;
    car.x -= nx * side * push * dt * 60;
    car.y -= ny * side * push * dt * 60;
    car.speed *= (1 - Math.min(0.5, dt * 2));
  }

  // Boost pads pay out once per pass.
  const pad = boostPadAt(car.x, car.y);
  if (pad && car.boostTime <= 0) {
    car.boostTime = 1.1;
    events.boosted = true;
  }

  // Progress along the track, for lap counting and race position.
  const s = info.s;
  let ds = s - car.lastS;
  if (ds > TRACK_LENGTH / 2) ds -= TRACK_LENGTH;
  if (ds < -TRACK_LENGTH / 2) ds += TRACK_LENGTH;
  car.progress += ds;
  car.lastS = s;
  car.wrongWay = ds < -0.5 && car.speed > 60;

  return events;
}

import { track } from './track.js';
function trackAngleAt(i) {
  return track.angles[((i % track.pts.length) + track.pts.length) % track.pts.length];
}

/** Resolve a gentle elastic bump between two cars (no pile-ups on lap 1). */
export function separateCars(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = CAR_LENGTH * 0.82;
  if (d === 0 || d >= min) return;
  const push = (min - d) / 2;
  const nx = dx / d, ny = dy / d;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  const swap = a.speed;
  a.speed = a.speed * 0.6 + b.speed * 0.4;
  b.speed = b.speed * 0.6 + swap * 0.4;
}
