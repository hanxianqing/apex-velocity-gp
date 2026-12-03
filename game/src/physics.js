// physics.js — the driving model and the road. A car has a position, a heading and a
// speed; the road is the baked centreline from tracks.js. The model is arcade, not a
// sim: throttle builds speed, steering turns harder the slower you go, grass and
// sand drag you down, and nitro is a short, loud burst. Lap progress is an unwrapped
// distance along the centreline, so going backwards loses progress instead of
// cheating a lap.

import { ROAD_HALF } from './config.js';

/** A fresh car state, placed on the grid behind the start line. */
export function createCarState(track, gridSlot, stats) {
  // Grid slots stagger two abreast behind sample 0.
  const back = 40 + Math.floor(gridSlot / 2) * 70;
  const side = gridSlot % 2 === 0 ? -26 : 26;
  const idx = (track.n - Math.round(back / (track.length / track.n)) + track.n) % track.n;
  const [cx, cy] = track.pos[idx];
  const [tx, ty] = track.tan[idx];
  const nx = -ty;
  const ny = tx;
  const angle = Math.atan2(ty, tx);
  return {
    x: cx + nx * side,
    y: cy + ny * side,
    angle,
    speed: 0,
    steer: 0,
    offTrack: false,
    lateral: side,
    sample: idx,
    prevSample: idx,
    progress: -back, // distance along the track, 0 is the start line
    lap: 0,
    finished: false,
    finishTime: 0,
    nitroCharges: stats.nitro,
    nitroActive: 0,
    nitroCooldown: 0,
    skid: 0,
    stats,
    // per-lap timing, filled by the race
    lapStart: 0,
    lapTimes: [],
    lastLap: 0,
    bestLap: 0,
  };
}

/** Nearest centreline sample to (x, y), searching around a previous index first. */
export function nearestSample(track, x, y, prev) {
  const n = track.n;
  let best = prev;
  let bestD = Infinity;
  const scan = (i) => {
    const dx = track.pos[i][0] - x;
    const dy = track.pos[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  };
  // Local window first — a car cannot teleport between frames.
  for (let k = -48; k <= 48; k++) scan((prev + k + n) % n);
  // A coarse full sweep catches a reset or a big shunt.
  for (let i = 0; i < n; i += 6) scan(i);
  return { index: best, dist: Math.sqrt(bestD) };
}

/**
 * Advance one car by dt. Input is {throttle 0..1, brake, steer -1..1, nitro, handbrake}.
 * grip scales with the track (rain/snow) and drops off-road. Returns events.
 */
export function stepCar(car, input, track, dt, gripScale) {
  const events = [];
  const stats = car.stats;
  const s = nearestSample(track, car.x, car.y, car.sample);
  car.sample = s.index;
  const [px, py] = track.pos[s.index];
  const [tx, ty] = track.tan[s.index];
  // Lateral offset from the centreline (positive = left of travel).
  const dx = car.x - px;
  const dy = car.y - py;
  car.lateral = dx * -ty + dy * tx;
  car.offTrack = Math.abs(car.lateral) > ROAD_HALF;
  if (car.offTrack && !car.wasOffTrack) events.push('offtrack');
  car.wasOffTrack = car.offTrack;

  // Unwrap the sample index into continuous progress along the track.
  let delta = s.index - car.prevSample;
  if (delta > track.n / 2) delta -= track.n;
  if (delta < -track.n / 2) delta += track.n;
  car.prevSample = s.index;
  const stepLen = track.length / track.n;
  car.progress += delta * stepLen;
  const lapFloat = car.progress / track.length;
  const lap = Math.floor(lapFloat);
  if (lap > car.lap) {
    car.lap = lap;
    events.push('lap');
  }

  // Steering: full lock at low speed, less as speed rises; grip scales the turn.
  const speed01 = Math.min(1, Math.abs(car.speed) / stats.topSpeed);
  const steerAuthority = (1.9 - 1.1 * speed01) * stats.grip * gripScale;
  const targetSteer = input.steer * steerAuthority;
  car.steer += (targetSteer - car.steer) * Math.min(1, dt * 9);
  const turnRate = car.steer * (0.9 + 1.6 * (1 - speed01));
  car.angle += turnRate * dt * Math.sign(car.speed || 1) * Math.min(1, Math.abs(car.speed) / 60 + 0.15);

  // Longitudinal: throttle, braking, drag, off-road drag, nitro.
  const offRoadDrag = car.offTrack ? 0.55 : 1;
  if (input.nitro && car.nitroCharges > 0 && car.nitroCooldown <= 0 && car.speed > 40) {
    car.nitroCharges -= 1;
    car.nitroActive = 1.1;
    car.nitroCooldown = 1.6;
    events.push('nitro');
  }
  if (car.nitroActive > 0) car.nitroActive -= dt;
  if (car.nitroCooldown > 0) car.nitroCooldown -= dt;
  const boost = car.nitroActive > 0 ? 1.9 : 1;
  const accel = stats.accel * boost * offRoadDrag;
  if (input.throttle > 0) car.speed += accel * input.throttle * dt;
  if (input.brake) car.speed -= stats.accel * 1.5 * dt;
  if (input.handbrake) {
    car.speed -= stats.accel * 0.9 * dt;
    car.skid = 1;
  } else {
    car.skid = Math.max(0, car.skid - dt * 2);
  }
  // Drag and the top-speed cap; reverse is slow.
  const drag = 0.35 + 0.9 * speed01 * speed01;
  car.speed -= car.speed * drag * dt * (car.offTrack ? 2.2 : 1);
  const cap = stats.topSpeed * boost * (car.offTrack ? 0.55 : 1) * gripScale;
  if (car.speed > cap) car.speed = cap;
  if (car.speed < -140) car.speed = -140;
  if (!input.throttle && !input.brake && Math.abs(car.speed) < 12) car.speed = 0;

  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;
  return events;
}

/** Circle collision between two cars: push apart, and the trailing car takes the
 * bigger speed penalty — a shunt slows the one doing the shoving, so a pack can
 * sort itself out instead of grinding along at one speed. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 44;
  if (d >= min || d === 0) return false;
  const nx = dx / d;
  const ny = dy / d;
  const push = (min - d) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  // The car further back along the track did the shoving: it loses more speed.
  const aBehind = (a.progress ?? 0) < (b.progress ?? 0);
  const trailer = aBehind ? a : b;
  const leader = aBehind ? b : a;
  trailer.speed *= 0.88;
  leader.speed *= 0.98;
  return true;
}

/** Put a car back on the road at its nearest sample, facing along the track. */
export function resetToTrack(car, track) {
  const s = nearestSample(track, car.x, car.y, car.sample);
  const [px, py] = track.pos[s.index];
  const [tx, ty] = track.tan[s.index];
  car.x = px;
  car.y = py;
  car.angle = Math.atan2(ty, tx);
  car.speed = Math.min(car.speed, 80);
  car.sample = s.index;
  car.prevSample = s.index;
}
