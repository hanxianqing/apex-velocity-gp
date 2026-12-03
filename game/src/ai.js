// ai.js — the rival drivers. An AI steers toward a look-ahead point on the racing
// line (the centreline, nudged to the inside of corners), brakes for the corner
// speed the track allows, and makes small human mistakes scaled by skill. A gentle
// rubber band keeps the field close for a whole race: a rival far behind the player
// finds a little extra pace, one far ahead loses a little — never enough to hand
// the player a win, just enough that nobody runs away with it.

import { createRandom } from './random.js';

/** One AI driver bound to a car state. */
export function createAiDriver(rival, seed) {
  const rng = createRandom(seed);
  return {
    rival,
    rng,
    // A personal racing-line offset: each rival hugs a slightly different line.
    lineOffset: rng.range(-40, 40),
    // How often they lift or wobble (per second); lower skill means more of it.
    mistakeRate: (1 - rival.skill) * 0.55,
    mistakeTimer: rng.range(2, 6),
    wobble: 0,
    nitroTimer: rng.range(4, 12),
  };
}

/**
 * Decide one frame of input for an AI car. `playerProgress` is the player's
 * unwrapped distance so the rubber band can measure the gap; `others` are the
 * other cars on track, so a driver picks a side and passes instead of grinding
 * along the same line as the car ahead.
 */
export function aiInput(driver, car, track, dt, playerProgress, others = []) {
  const stats = car.stats;
  const skill = driver.rival.skill;
  const stepLen = track.length / track.n;

  // Look ahead: the further ahead, the smoother the line, but slower to react.
  const look = Math.max(6, Math.round((car.speed * 0.42) / stepLen));
  const aimIdx = (car.sample + look) % track.n;
  // Nudge the aim point toward the inside of the corner ahead.
  let aheadCurve = 0;
  for (let k = 0; k < 20; k++) aheadCurve += track.curve[(car.sample + k) % track.n];
  const [ax, ay] = track.pos[aimIdx];
  const [tx, ty] = track.tan[aimIdx];
  const nx = -ty;
  const ny = tx;
  let offset = driver.lineOffset - Math.max(-30, Math.min(30, aheadCurve * 900));
  // Traffic: a car close ahead on our line means pick a side and pass it.
  const hx = Math.cos(car.angle);
  const hy = Math.sin(car.angle);
  for (const o of others) {
    if (o === car) continue;
    const dx = o.x - car.x;
    const dy = o.y - car.y;
    const ahead = dx * hx + dy * hy;
    if (ahead < 20 || ahead > 220) continue;
    const lat = dx * -hy + dy * hx;
    if (Math.abs(lat) > 52) continue;
    // Pass on the side with more road, or the driver's preferred side.
    const side = lat >= 0 ? -1 : 1;
    offset += side * 62;
    break;
  }
  offset = Math.max(-48, Math.min(48, offset));
  const targetX = ax + nx * offset;
  const targetY = ay + ny * offset;

  const wantAngle = Math.atan2(targetY - car.y, targetX - car.x);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  let steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Corner speed: the track tells us what it allows; skill sets how close to
  // the limit the driver dares to run.
  const cornerSpeed = track.speedAt(car.sample, stats.topSpeed) * (0.86 + skill * 0.13);
  // Rubber band: up to +/-10% pace by the gap to the player, capped so it never
  // decides a race by itself.
  const gap = playerProgress - car.progress;
  const band = Math.max(-0.1, Math.min(0.1, gap / 7000));
  const targetSpeed = cornerSpeed * (1 + band);

  // Mistakes: a brief lift or wobble, more often for weaker drivers.
  driver.mistakeTimer -= dt;
  if (driver.mistakeTimer <= 0) {
    driver.mistakeTimer = driver.rng.range(3, 9);
    driver.wobble = driver.rng.range(0.5, 1.4);
  }
  if (driver.wobble > 0) {
    driver.wobble -= dt;
    steer += Math.sin(driver.wobble * 9) * 0.25;
  }

  let throttle = 1;
  let brake = false;
  if (car.speed > targetSpeed) {
    throttle = 0.25;
    if (car.speed > targetSpeed * 1.12) brake = true;
  }
  // If badly off line or facing the wrong way, slow down and steer harder.
  if (Math.abs(car.lateral) > 70 || Math.abs(diff) > 1.1) {
    throttle = 0.3;
    if (Math.abs(diff) > 1.6) brake = true;
  }
  // Stuck (spun around or beached): reverse out, then carry on.
  if (car.speed < 8 && Math.abs(diff) > 2.2) {
    return { throttle: 0, brake: true, steer: -steer, nitro: false, handbrake: false };
  }

  // Nitro on a straight, when the tank allows it.
  driver.nitroTimer -= dt;
  let nitro = false;
  if (driver.nitroTimer <= 0 && car.nitroCharges > 0 && Math.abs(track.curve[car.sample]) < 0.02 && car.speed > 200) {
    nitro = true;
    driver.nitroTimer = driver.rng.range(9, 18);
  }
  return { throttle, brake, steer, nitro, handbrake: false };
}
