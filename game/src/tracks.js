// tracks.js — the twelve championship circuits. Each track is a closed Catmull-Rom
// spline through hand-placed control points, baked into evenly spaced samples with
// tangents, cumulative distance and curvature, so physics, AI and rendering all read
// the same road. Surface, weather and time of day change grip and the look, never
// the layout: a track you can recognise from one screenshot.

import { TRACK_SAMPLES } from './config.js';

/**
 * A track definition: what a designer writes.
 *  points: [x, y] control points, world units, closed loop.
 *  surface: 'asphalt' | 'street' | 'desert' | 'forest' | 'snow' | 'coast'
 *  weather: 'clear' | 'rain'   time: 'day' | 'dusk' | 'night'
 *  grip: 1.0 is dry asphalt; rain and snow run lower.
 *  par: a competitive total time in seconds for 3 laps, used for medals in time trial.
 */
export const TRACK_DEFS = [
  {
    id: 'sunfield', name: 'Sunfield Circuit', tag: 'The classic opener — fast sweepers, one hard brake zone.',
    surface: 'asphalt', weather: 'clear', time: 'day', grip: 1.0, par: 79, // solo bot 75.1s × 1.05
    points: [[500, 500], [1200, 380], [2000, 400], [2700, 520], [2950, 900], [2750, 1300], [2900, 1650], [2400, 1900], [1600, 1850], [900, 1950], [420, 1650], [300, 1100]],
  },
  {
    id: 'harbor', name: 'Harbor Street GP', tag: 'Concrete walls, ninety-degree corners, no room for error.',
    surface: 'street', weather: 'clear', time: 'dusk', grip: 0.98, par: 91, // solo bot 86.5s × 1.05
    points: [[600, 600], [1400, 550], [2100, 620], [2600, 580], [2850, 900], [2500, 1050], [2700, 1400], [2100, 1500], [1900, 1850], [1200, 1750], [900, 1400], [450, 1500], [380, 1000]],
  },
  {
    id: 'dune', name: 'Dune Rush', tag: 'Wide desert sweepers — carry speed, mind the sand.',
    surface: 'desert', weather: 'clear', time: 'day', grip: 0.96, par: 68, // solo bot 65.2s × 1.05
    points: [[700, 800], [1500, 450], [2400, 550], [2950, 1000], [2700, 1600], [2000, 1950], [1200, 1800], [600, 1950], [350, 1400]],
  },
  {
    id: 'pinewood', name: 'Pinewood Loop', tag: 'A forest ribbon of S-curves — rhythm beats horsepower.',
    surface: 'forest', weather: 'clear', time: 'day', grip: 0.99, par: 95, // solo bot 90.4s × 1.05
    points: [[600, 700], [1100, 450], [1700, 650], [2200, 450], [2800, 700], [2900, 1200], [2400, 1500], [2600, 1900], [1800, 1850], [1400, 1500], [800, 1700], [400, 1300]],
  },
  {
    id: 'glacier', name: 'Glacier Pass', tag: 'Hairpins on ice — brake early or visit the snowbank.',
    surface: 'snow', weather: 'clear', time: 'day', grip: 0.88, par: 85, // solo bot 80.7s × 1.05
    points: [[800, 600], [1600, 500], [2400, 600], [2900, 900], [2600, 1200], [2900, 1550], [2200, 1700], [1800, 1950], [1100, 1800], [700, 1500], [350, 1600], [400, 1000]],
  },
  {
    id: 'neonbay', name: 'Neon Bay', tag: 'Night streets under the signs — grip is fine, vision is not.',
    surface: 'street', weather: 'clear', time: 'night', grip: 0.98, par: 82, // solo bot 77.7s × 1.05
    points: [[550, 750], [1300, 500], [2000, 550], [2650, 700], [2900, 1100], [2500, 1350], [2750, 1750], [2000, 1900], [1300, 1750], [900, 1950], [450, 1600], [350, 1100]],
  },
  {
    id: 'stormcoast', name: 'Storm Coast', tag: 'Rain on the cliff road — the fastest line is the wettest.',
    surface: 'coast', weather: 'rain', time: 'day', grip: 0.86, par: 81, // solo bot 77.5s × 1.05
    points: [[600, 900], [1200, 500], [1900, 450], [2600, 600], [2950, 1000], [2700, 1450], [2900, 1850], [2100, 1950], [1400, 1800], [800, 1950], [400, 1500]],
  },
  {
    id: 'emberridge', name: 'Ember Ridge', tag: 'Mountain switchbacks at dusk — short straights, big braking.',
    surface: 'asphalt', weather: 'clear', time: 'dusk', grip: 0.97, par: 85, // solo bot 80.9s × 1.05
    points: [[700, 650], [1400, 480], [2100, 600], [2700, 550], [2950, 950], [2550, 1150], [2850, 1500], [2300, 1750], [1900, 1950], [1200, 1850], [650, 1950], [380, 1450], [420, 950]],
  },
  {
    id: 'sakura', name: 'Sakura Sprint', tag: 'Flowing curves under the blossom — a momentum circuit.',
    surface: 'forest', weather: 'clear', time: 'day', grip: 1.0, par: 77, // solo bot 73.4s × 1.05
    points: [[650, 700], [1300, 450], [2000, 480], [2650, 650], [2900, 1100], [2600, 1500], [2800, 1850], [2000, 1950], [1200, 1800], [600, 1900], [350, 1300]],
  },
  {
    id: 'thundervalley', name: 'Thunder Valley', tag: 'A technical bowl in the rain — every corner punishes greed.',
    surface: 'asphalt', weather: 'rain', time: 'dusk', grip: 0.85, par: 83, // solo bot 79.1s × 1.05
    points: [[700, 600], [1500, 480], [2200, 550], [2800, 800], [2900, 1250], [2500, 1550], [2700, 1900], [1900, 1950], [1300, 1700], [700, 1850], [400, 1400], [450, 950]],
  },
  {
    id: 'midnightmetro', name: 'Midnight Metro', tag: 'One endless straight, one brutal hairpin, all at night.',
    surface: 'street', weather: 'clear', time: 'night', grip: 0.98, par: 83, // solo bot 79.1s × 1.05
    points: [[500, 800], [1300, 550], [2200, 500], [2900, 750], [2950, 1300], [2600, 1600], [2800, 1900], [1900, 1950], [1100, 1850], [500, 1950], [350, 1400]],
  },
  {
    id: 'crownjewel', name: 'Crown Jewel Circuit', tag: 'The finale — long, fast, and unforgiving. Champions are made here.',
    surface: 'asphalt', weather: 'clear', time: 'day', grip: 1.0, par: 82, // solo bot 78.3s × 1.05
    points: [[600, 650], [1200, 420], [1900, 450], [2500, 550], [2950, 900], [2750, 1250], [2950, 1650], [2400, 1900], [1700, 1950], [1100, 1750], [550, 1900], [350, 1400], [400, 950]],
  },
];

/** Catmull-Rom point on a closed loop of control points. */
function splinePoint(p, i, t) {
  const n = p.length;
  const p0 = p[(i - 1 + n) % n];
  const p1 = p[i % n];
  const p2 = p[(i + 1) % n];
  const p3 = p[(i + 2) % n];
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/**
 * Bake a track definition into samples a race can query in O(1) neighbourhoods.
 * Returns positions, tangents, curvature, cumulative distance and total length,
 * plus the world bounds for the minimap and camera.
 */
export function bakeTrack(def) {
  const raw = [];
  const per = TRACK_SAMPLES / def.points.length;
  for (let i = 0; i < def.points.length; i++) {
    for (let k = 0; k < per; k++) raw.push(splinePoint(def.points, i, k / per));
  }
  // Resample to even spacing so distance along the track is linear in the index.
  const cum0 = [0];
  for (let i = 1; i < raw.length; i++) {
    cum0.push(cum0[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  }
  const total0 = cum0[cum0.length - 1] + Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]);
  const pos = [];
  let seg = 0;
  for (let s = 0; s < TRACK_SAMPLES; s++) {
    const d = (s / TRACK_SAMPLES) * total0;
    while (seg < cum0.length - 2 && cum0[seg + 1] < d) seg++;
    const d0 = cum0[seg];
    const d1 = seg + 1 < cum0.length ? cum0[seg + 1] : total0;
    const t = d1 > d0 ? (d - d0) / (d1 - d0) : 0;
    const a = raw[seg];
    const b = seg + 1 < raw.length ? raw[seg + 1] : raw[0];
    pos.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  const n = pos.length;
  const tan = [];
  const curve = [];
  const cum = [0];
  for (let i = 0; i < n; i++) {
    const a = pos[(i - 1 + n) % n];
    const b = pos[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    tan.push([dx / len, dy / len]);
    const a1 = Math.atan2(pos[(i + 1) % n][1] - pos[i][1], pos[(i + 1) % n][0] - pos[i][0]);
    const a0 = Math.atan2(pos[i][1] - pos[(i - 1 + n) % n][1], pos[i][0] - pos[(i - 1 + n) % n][0]);
    let da = a1 - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    curve.push(da);
    if (i > 0) cum.push(cum[i - 1] + Math.hypot(pos[i][0] - pos[i - 1][0], pos[i][1] - pos[i - 1][1]));
  }
  const length = cum[n - 1] + Math.hypot(pos[0][0] - pos[n - 1][0], pos[0][1] - pos[n - 1][1]);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pos) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return {
    def, pos, tan, curve, cum, length, n,
    bounds: { minX: minX - 200, minY: minY - 200, maxX: maxX + 200, maxY: maxY + 200 },
    /** Distance along the track of sample i. */
    distAt(i) {
      return cum[((i % n) + n) % n];
    },
    /** Target speed (world units/s) a driver should aim for at sample i. */
    speedAt(i, topSpeed) {
      let worst = 0;
      for (let k = 0; k < 26; k++) worst = Math.max(worst, Math.abs(curve[(i + k) % n]));
      // Curvature per sample step; sharper ahead means slower now.
      const corner = Math.min(1, worst * 26);
      return topSpeed * (1 - 0.62 * corner);
    },
  };
}

/** All baked tracks, in championship order. */
export const TRACKS = TRACK_DEFS.map(bakeTrack);

/** Look a track up by id. */
export function trackById(id) {
  return TRACKS.find((t) => t.def.id === id) ?? TRACKS[0];
}
