// render.js — everything the player sees, drawn on one canvas. The world is drawn
// north-up with a camera that follows the player; menus are drawn on the same canvas
// with clickable buttons (registered into ui.buttons each frame for hit-testing).
// Weather and time of day are drawn, not just named: rain streaks, dusk tint, night
// darkness with headlight cones.

import { VIEW_W, VIEW_H, ROAD_HALF, RACE_LAPS } from './config.js';
import { createRandom } from './random.js';
import { fmtTime, placeText } from './career.js';
import { CARS, carStats, UPGRADES } from './cars.js';

/** Hash a string to a seed so a track's decoration never moves between runs. */
function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Surface palettes: ground, road, edge, decoration colours. */
const SURFACES = {
  asphalt: { ground: '#3d7a3a', ground2: '#35702f', road: '#3a3f47', edge: '#e8e8e8', decor: ['#2c5c28', '#4c8a3f', '#6b8f5a'] },
  street: { ground: '#5a5f6b', ground2: '#4c515c', road: '#33373f', edge: '#f5c542', decor: ['#7a8296', '#3a3f4a', '#8a6d4b'] },
  desert: { ground: '#d9b380', ground2: '#cfa66e', road: '#4a4640', edge: '#fff3d6', decor: ['#b98d54', '#a67c48', '#8f6f3e'] },
  forest: { ground: '#2f6b33', ground2: '#285c2b', road: '#3a3f47', edge: '#e8e8e8', decor: ['#1e4d22', '#3f7d34', '#5c8a3f'] },
  snow: { ground: '#e8eef2', ground2: '#dde6ec', road: '#4a4f57', edge: '#c0392b', decor: ['#b9cdd8', '#9fb8c8', '#7fa3b5'] },
  coast: { ground: '#7fae7a', ground2: '#6f9e6a', road: '#3a3f47', edge: '#e8e8e8', decor: ['#4d7d8a', '#5d8f7a', '#8a9a6b'] },
};

/** Precomputed decoration for a track: trees, rocks, stands and tyre stacks placed off-road. */
const decorCache = new Map();
function trackDecor(track) {
  const key = track.def.id;
  if (decorCache.has(key)) return decorCache.get(key);
  const rng = createRandom(hashSeed(key));
  const items = [];
  const b = track.bounds;
  for (let i = 0; i < 320; i++) {
    const x = rng.range(b.minX, b.maxX);
    const y = rng.range(b.minY, b.maxY);
    // Keep it off the road: nearest sample must be well clear.
    let near = Infinity;
    for (let s = 0; s < track.n; s += 8) {
      const dx = track.pos[s][0] - x;
      const dy = track.pos[s][1] - y;
      const d = dx * dx + dy * dy;
      if (d < near) near = d;
    }
    if (near < (ROAD_HALF + 55) * (ROAD_HALF + 55)) continue;
    const kind = track.def.surface === 'street' || track.def.surface === 'coast'
      ? rng.pick(['building', 'building', 'tree', 'stand'])
      : rng.pick(['tree', 'tree', 'tree', 'rock', 'stand', 'tyres']);
    items.push({ x, y, kind, size: rng.range(14, 42), rot: rng.range(0, Math.PI * 2) });
  }
  decorCache.set(key, items);
  return items;
}

/** Draw a rounded rectangle path. */
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Register a clickable button and draw it; returns nothing, hit-testing reads ui.buttons. */
export function button(ctx, ui, id, x, y, w, h, label, opts = {}) {
  const hover = ui.hover && ui.hover.x >= x && ui.hover.x <= x + w && ui.hover.y >= y && ui.hover.y <= y + h;
  ctx.save();
  ctx.fillStyle = opts.disabled ? '#3a3f47' : hover ? '#f5c542' : (opts.accent ? '#e5484d' : '#23272e');
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = opts.accent ? '#ffd166' : '#4a505c';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = opts.disabled ? '#8a8f99' : hover ? '#14161a' : '#f2f2f2';
  ctx.font = `700 ${opts.small ? 16 : 20}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.restore();
  ui.buttons.push({ id, x, y, w, h, disabled: !!opts.disabled });
}

/** Small label helper. */
function label(ctx, text, x, y, size, color, align = 'left', weight = 700) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** The road, ground, decoration and start line for one track. */
export function drawTrack(ctx, track, cam) {
  const pal = SURFACES[track.def.surface];
  const n = track.n;
  // The visible world is wider than the layout when the camera zooms out.
  const vw = VIEW_W / (cam.scale || 1);
  const vh = VIEW_H / (cam.scale || 1);
  ctx.save();
  ctx.fillStyle = pal.ground;
  ctx.fillRect(cam.x - vw / 2 - 40, cam.y - vh / 2 - 40, vw + 80, vh + 80);
  // Ground mottling.
  ctx.fillStyle = pal.ground2;
  const rng = createRandom(hashSeed(track.def.id + '-ground'));
  for (let i = 0; i < 26; i++) {
    const x = cam.x + rng.range(-vw / 2, vw / 2);
    const y = cam.y + rng.range(-vh / 2, vh / 2);
    ctx.beginPath();
    ctx.ellipse(x, y, rng.range(40, 130), rng.range(25, 70), rng.range(0, 3), 0, Math.PI * 2);
    ctx.fill();
  }
  // Decoration.
  for (const d of trackDecor(track)) {
    if (Math.abs(d.x - cam.x) > vw / 2 + 80 || Math.abs(d.y - cam.y) > vh / 2 + 80) continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.rot);
    if (d.kind === 'tree') {
      ctx.fillStyle = pal.decor[0];
      ctx.beginPath();
      ctx.arc(0, 0, d.size * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.decor[1];
      ctx.beginPath();
      ctx.arc(-d.size * 0.25, -d.size * 0.2, d.size * 0.45, 0, Math.PI * 2);
      ctx.fill();
    } else if (d.kind === 'rock') {
      ctx.fillStyle = '#8d8d8d';
      ctx.beginPath();
      ctx.ellipse(0, 0, d.size * 0.7, d.size * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (d.kind === 'building') {
      ctx.fillStyle = pal.decor[2];
      ctx.fillRect(-d.size / 2, -d.size / 2, d.size, d.size);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(-d.size / 2 + 4, -d.size / 2 + 4, d.size - 8, 6);
    } else if (d.kind === 'stand') {
      ctx.fillStyle = '#c0392b';
      ctx.fillRect(-d.size, -d.size / 2, d.size * 2, d.size);
      ctx.fillStyle = '#f2f2f2';
      for (let k = -2; k <= 2; k++) ctx.fillRect(k * d.size * 0.36 - 2, -d.size / 2 + 3, 4, d.size - 6);
    } else {
      ctx.fillStyle = '#1c1c22';
      ctx.beginPath();
      ctx.arc(0, 0, d.size * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f2f2f2';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }
  // Road: white underlay for the edge, asphalt body, dashed centre line.
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(track.pos[0][0], track.pos[0][1]);
    for (let i = 1; i < n; i++) ctx.lineTo(track.pos[i][0], track.pos[i][1]);
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = pal.edge;
  ctx.lineWidth = ROAD_HALF * 2 + 10;
  path();
  ctx.stroke();
  ctx.strokeStyle = pal.road;
  ctx.lineWidth = ROAD_HALF * 2;
  path();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 30]);
  path();
  ctx.stroke();
  ctx.setLineDash([]);
  // Red/white curbs where the road bends hard.
  for (let i = 0; i < n; i += 2) {
    if (Math.abs(track.curve[i]) < 0.055) continue;
    const [x, y] = track.pos[i];
    const [tx, ty] = track.tan[i];
    const nx = -ty;
    const ny = tx;
    ctx.strokeStyle = (Math.floor(i / 4) % 2 === 0) ? '#e5484d' : '#f2f2f2';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(x + nx * (ROAD_HALF + 2), y + ny * (ROAD_HALF + 2));
    ctx.lineTo(x + nx * (ROAD_HALF + 2) + tx * 14, y + ny * (ROAD_HALF + 2) + ty * 14);
    ctx.stroke();
  }
  // Checkered start/finish line across the road at sample 0.
  const [sx, sy] = track.pos[0];
  const [stx, sty] = track.tan[0];
  const snx = -sty;
  const sny = stx;
  for (let k = -4; k < 4; k++) {
    for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (k + j) % 2 === 0 ? '#111' : '#fff';
      const cx = sx + snx * (k * 13 + 6.5) + stx * (j * 9 - 9);
      const cy = sy + sny * (k * 13 + 6.5) + sty * (j * 9 - 9);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.atan2(sty, stx));
      ctx.fillRect(-6.5, -4.5, 13, 9);
      ctx.restore();
    }
  }
  ctx.restore();
}

/** One car, drawn top-down: silhouette by shape, body colour, number and trim. */
export function drawCar(ctx, car, isPlayer, night) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  const body = car.def.body;
  const trim = car.def.trim;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(3, 4, 26, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body by silhouette.
  ctx.fillStyle = body;
  if (car.def.shape === 'openwheel') {
    roundRect(ctx, -18, -9, 36, 18, 6);
    ctx.fill();
    ctx.fillStyle = '#14161a';
    ctx.fillRect(-26, -13, 8, 6);
    ctx.fillRect(-26, 7, 8, 6);
    ctx.fillRect(16, -13, 8, 6);
    ctx.fillRect(16, 7, 8, 6);
  } else if (car.def.shape === 'gt') {
    roundRect(ctx, -24, -11, 48, 22, 9);
    ctx.fill();
    ctx.fillStyle = trim;
    ctx.fillRect(2, -11, 10, 22);
  } else if (car.def.shape === 'hatch') {
    roundRect(ctx, -20, -12, 40, 24, 10);
    ctx.fill();
    ctx.fillStyle = trim;
    ctx.fillRect(-4, -12, 8, 24);
  } else {
    roundRect(ctx, -22, -10, 44, 20, 8);
    ctx.fill();
    ctx.fillStyle = trim;
    ctx.fillRect(0, -10, 9, 20);
  }
  // Windshield and rear window.
  ctx.fillStyle = 'rgba(20,30,44,0.85)';
  ctx.fillRect(6, -7, 9, 14);
  ctx.fillRect(-14, -7, 6, 14);
  // Number roundel.
  ctx.fillStyle = '#f2f2f2';
  ctx.beginPath();
  ctx.arc(-2, 0, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#14161a';
  ctx.font = '700 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), -2, 0.5);
  // Player marker.
  if (isPlayer) {
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2.5;
    roundRect(ctx, -27, -15, 54, 30, 11);
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(0, -30);
    ctx.lineTo(-7, -20);
    ctx.lineTo(7, -20);
    ctx.closePath();
    ctx.fill();
  }
  // Nitro flame.
  if (car.nitroActive > 0) {
    ctx.fillStyle = '#ff9f1c';
    ctx.beginPath();
    ctx.moveTo(-24, -7);
    ctx.lineTo(-24 - 14 - Math.random() * 10, 0);
    ctx.lineTo(-24, 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe66d';
    ctx.beginPath();
    ctx.moveTo(-24, -4);
    ctx.lineTo(-24 - 10 - Math.random() * 8, 0);
    ctx.lineTo(-24, 4);
    ctx.closePath();
    ctx.fill();
  }
  // Headlight cones at night.
  if (night) {
    const grad = ctx.createLinearGradient(24, 0, 190, 0);
    grad.addColorStop(0, 'rgba(255,244,190,0.30)');
    grad.addColorStop(1, 'rgba(255,244,190,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(22, -8);
    ctx.lineTo(190, -46);
    ctx.lineTo(190, 46);
    ctx.lineTo(22, 8);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Skid marks and dust left behind by the cars. */
export function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife) * (p.kind === 'skid' ? 0.5 : 0.7);
    if (p.kind === 'skid') {
      ctx.strokeStyle = '#14161a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + p.vx * 0.05, p.y + p.vy * 0.05);
      ctx.stroke();
    } else if (p.kind === 'dust') {
      ctx.fillStyle = '#cbb98f';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/** Weather and time-of-day overlays: rain streaks, dusk warmth, night dark. */
export function drawWeather(ctx, track, timeMs, cam) {
  const def = track.def;
  const vw = VIEW_W / (cam.scale || 1);
  const vh = VIEW_H / (cam.scale || 1);
  if (def.time === 'night') {
    ctx.save();
    ctx.fillStyle = 'rgba(8,10,28,0.42)';
    ctx.fillRect(cam.x - vw / 2, cam.y - vh / 2, vw, vh);
    ctx.restore();
  } else if (def.time === 'dusk') {
    ctx.save();
    ctx.fillStyle = 'rgba(255,120,40,0.10)';
    ctx.fillRect(cam.x - vw / 2, cam.y - vh / 2, vw, vh);
    ctx.restore();
  }
  if (def.weather === 'rain') {
    ctx.save();
    ctx.strokeStyle = 'rgba(200,220,255,0.5)';
    ctx.lineWidth = 1.5;
    const rng = createRandom(7);
    for (let i = 0; i < 90; i++) {
      const x = cam.x + rng.range(-vw / 2, vw / 2);
      const fall = (timeMs / 9 + i * 37) % (vh + 60);
      const yy = cam.y - vh / 2 - 30 + fall;
      ctx.beginPath();
      ctx.moveTo(x, yy);
      ctx.lineTo(x - 5, yy + 16);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** Minimap: the whole track with dots for every car, top-right. */
export function drawMinimap(ctx, race) {
  const track = race.track;
  const b = track.bounds;
  const w = 190;
  const h = 120;
  const x0 = VIEW_W - w - 16;
  const y0 = 16;
  const sx = w / (b.maxX - b.minX);
  const sy = h / (b.maxY - b.minY);
  const s = Math.min(sx, sy);
  const ox = x0 + (w - (b.maxX - b.minX) * s) / 2;
  const oy = y0 + (h - (b.maxY - b.minY) * s) / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(10,12,16,0.72)';
  roundRect(ctx, x0 - 6, y0 - 6, w + 12, h + 12, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < track.n; i++) {
    const px = ox + (track.pos[i][0] - b.minX) * s;
    const py = oy + (track.pos[i][1] - b.minY) * s;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.strokeStyle = '#f2f2f2';
  ctx.lineWidth = 3;
  ctx.stroke();
  for (const r of race.racers) {
    const px = ox + (r.car.x - b.minX) * s;
    const py = oy + (r.car.y - b.minY) * s;
    ctx.fillStyle = r.isPlayer ? '#ffd166' : r.car.def.body;
    ctx.beginPath();
    ctx.arc(px, py, r.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (r.isPlayer) {
      ctx.strokeStyle = '#14161a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** The race HUD: position, lap, clock, speed, nitro, lap times. */
export function drawHud(ctx, race) {
  const p = race.racers[0];
  const pos = racePosition(race, p);
  ctx.save();
  // Position + lap, top-left.
  ctx.fillStyle = 'rgba(10,12,16,0.72)';
  roundRect(ctx, 14, 14, 210, 86, 10);
  ctx.fill();
  label(ctx, `${placeText(pos)} / ${race.racers.length}`, 28, 40, 30, '#ffd166', 'left', 800);
  label(ctx, `LAP ${Math.min(p.car.lap + 1, RACE_LAPS)} / ${RACE_LAPS}`, 28, 72, 20, '#f2f2f2');
  label(ctx, race.mode === 'time' ? 'TIME TRIAL' : race.mode === 'champ' ? `CHAMPIONSHIP · ROUND ${race.round + 1}` : 'SINGLE RACE', 28, 92, 12, '#9aa3b2');
  // Clock + laps, under the minimap.
  label(ctx, fmtTime(race.time), VIEW_W - 16, 168, 22, '#f2f2f2', 'right', 800);
  if (p.car.lastLap > 0) label(ctx, `LAST ${fmtTime(p.car.lastLap)}`, VIEW_W - 16, 192, 14, '#9aa3b2', 'right');
  if (p.car.bestLap > 0) label(ctx, `BEST ${fmtTime(p.car.bestLap)}`, VIEW_W - 16, 212, 14, '#7ee787', 'right');
  // Speed + nitro, bottom-right.
  const kmh = Math.round(Math.abs(p.car.speed) * 0.62);
  ctx.fillStyle = 'rgba(10,12,16,0.72)';
  roundRect(ctx, VIEW_W - 216, VIEW_H - 92, 202, 78, 10);
  ctx.fill();
  label(ctx, String(kmh), VIEW_W - 96, VIEW_H - 62, 40, '#f2f2f2', 'right', 800);
  label(ctx, 'km/h', VIEW_W - 30, VIEW_H - 58, 15, '#9aa3b2', 'right');
  const maxNitro = Math.max(1, p.car.stats.nitro);
  for (let i = 0; i < maxNitro; i++) {
    ctx.fillStyle = i < p.car.nitroCharges ? '#ff9f1c' : 'rgba(255,255,255,0.18)';
    roundRect(ctx, VIEW_W - 200 + i * 34, VIEW_H - 34, 28, 12, 4);
    ctx.fill();
  }
  label(ctx, 'NITRO [SHIFT]', VIEW_W - 200, VIEW_H - 44, 11, '#9aa3b2');
  // Track name, bottom-left.
  label(ctx, race.track.def.name.toUpperCase(), 18, VIEW_H - 26, 15, 'rgba(255,255,255,0.85)');
  const cond = `${race.track.def.surface.toUpperCase()} · ${race.track.def.weather.toUpperCase()} · ${race.track.def.time.toUpperCase()}`;
  label(ctx, cond, 18, VIEW_H - 48, 12, 'rgba(255,255,255,0.55)');
  // Off-track warning / final lap / wrong way.
  if (race.countdown <= 0) {
    if (p.car.offTrack) label(ctx, 'OFF TRACK — SLOWING', VIEW_W / 2, 120, 20, '#ffb020', 'center', 800);
    if (p.car.lap === RACE_LAPS - 1 && !p.car.finished) label(ctx, 'FINAL LAP', VIEW_W / 2, 120, 22, '#ffd166', 'center', 800);
    if (race.wrongWay) label(ctx, 'WRONG WAY — TURN AROUND', VIEW_W / 2, 150, 20, '#e5484d', 'center', 800);
  }
  ctx.restore();
}

/** Live position of a racer by progress (1 = leading). */
export function racePosition(race, racer) {
  let pos = 1;
  for (const other of race.racers) {
    if (other !== racer && (other.car.finished ? Infinity : other.car.progress) > (racer.car.finished ? Infinity : racer.car.progress)) pos++;
  }
  return pos;
}

/** Countdown lights and GO. */
export function drawCountdown(ctx, race) {
  if (race.countdown <= 0) return;
  const n = Math.ceil(race.countdown);
  ctx.save();
  ctx.fillStyle = 'rgba(10,12,16,0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Lights fill in as the count drops: 3 -> one light, 2 -> two, 1 -> three.
  const lit = 4 - n;
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < lit ? '#e5484d' : '#3a3f47';
    ctx.beginPath();
    ctx.arc(VIEW_W / 2 - 70 + i * 70, 240, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f2f2f2';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  label(ctx, n > 3 ? 'READY' : String(n), VIEW_W / 2, 340, 64, '#f2f2f2', 'center', 800);
  ctx.restore();
}

/** Shared menu chrome: dark backdrop, title and subtitle. */
function menuShell(ctx, title, sub) {
  ctx.save();
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#141a26');
  g.addColorStop(1, '#0b0e14');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // A faint track ribbon behind the menu.
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 60;
  ctx.beginPath();
  ctx.moveTo(-40, 560);
  ctx.bezierCurveTo(300, 420, 500, 660, 800, 540);
  ctx.bezierCurveTo(1050, 440, 1150, 620, 1340, 520);
  ctx.stroke();
  label(ctx, title, 64, 78, 46, '#f2f2f2', 'left', 800);
  if (sub) label(ctx, sub, 64, 116, 17, '#9aa3b2');
  ctx.restore();
}

/** Title screen. */
export function drawTitle(ctx, ui, save) {
  menuShell(ctx, 'APEX VELOCITY GP', 'Twelve circuits. Six machines. One champion.');
  label(ctx, 'GRAND PRIX CHAMPIONSHIP', 64, 160, 20, '#f5c542');
  const y = 210;
  button(ctx, ui, 'mode-champ', 64, y, 340, 56, '🏆  Championship', { accent: true });
  button(ctx, ui, 'mode-single', 64, y + 70, 340, 56, 'Single Race');
  button(ctx, ui, 'mode-time', 64, y + 140, 340, 56, 'Time Trial');
  button(ctx, ui, 'garage', 64, y + 210, 340, 56, 'Garage & Upgrades');
  button(ctx, ui, 'standings', 64, y + 280, 340, 56, 'Championship Standings');
  button(ctx, ui, 'howto', 64, y + 350, 340, 56, 'How to Play');
  // Career card, right side.
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  roundRect(ctx, 470, 210, 420, 240, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.stroke();
  label(ctx, 'YOUR CAREER', 500, 240, 15, '#9aa3b2');
  label(ctx, `${save.credits} credits`, 500, 282, 30, '#ffd166', 'left', 800);
  label(ctx, `Races: ${save.races}   Wins: ${save.wins}`, 500, 322, 18, '#f2f2f2');
  label(ctx, `Medals: ${Object.keys(save.medals).length} / 12 tracks`, 500, 350, 18, '#f2f2f2');
  label(ctx, `Championship rounds done: ${save.champ.roundsDone.length} / 12`, 500, 378, 18, '#f2f2f2');
  label(ctx, `Car: ${CARS.find((c) => c.id === save.carId)?.name ?? 'Comet S'}`, 500, 410, 18, '#f2f2f2');
  ctx.restore();
  label(ctx, 'Drive: WASD / arrows · Nitro: Shift · Brake: Space · Pause: Esc · Reset: R', 64, VIEW_H - 30, 14, '#6b7280');
  label(ctx, 'Sound: ' + (ui.muted ? 'OFF (M)' : 'ON (M)'), 64, VIEW_H - 56, 14, '#6b7280');
}

/** Mode picker: which way into the championship. */
export function drawMode(ctx, ui, mode, save, tracks) {
  const titles = {
    champ: ['CHAMPIONSHIP', 'Race all twelve rounds. Points decide the champion.'],
    single: ['SINGLE RACE', 'Pick a circuit, pick your car, beat six rivals.'],
    time: ['TIME TRIAL', 'Just you and the clock. Beat the par time for a medal.'],
  };
  const [t, s] = titles[mode];
  menuShell(ctx, t, s);
  label(ctx, 'CHOOSE A CIRCUIT', 64, 160, 18, '#f5c542');
  drawTrackGrid(ctx, ui, mode, save, tracks);
  button(ctx, ui, 'back-title', 64, VIEW_H - 70, 160, 46, '← Back');
}

/** The twelve-circuit grid, shared by the three modes. */
export function drawTrackGrid(ctx, ui, mode, save, tracks) {
  const cellW = 268;
  const cellH = 108;
  const gap = 16;
  for (let i = 0; i < 12; i++) {
    const track = tracks[i];
    const col = i % 4;
    const row = Math.floor(i / 4);
    const x = 64 + col * (cellW + gap);
    const y = 190 + row * (cellH + gap);
    const medal = save.medals[track.def.id];
    const best = save.bestLap[track.def.id];
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    roundRect(ctx, x, y, cellW, cellH, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    label(ctx, `${i + 1}. ${track.def.name}`, x + 14, y + 24, 17, '#f2f2f2');
    label(ctx, `${track.def.surface} · ${track.def.weather} · ${track.def.time}`, x + 14, y + 48, 12, '#9aa3b2');
    label(ctx, medal ? { gold: '🥇 GOLD', silver: '🥈 SILVER', bronze: '🥉 BRONZE' }[medal] : 'No medal yet', x + 14, y + 72, 13, medal ? '#ffd166' : '#6b7280');
    if (best) label(ctx, `Best lap ${fmtTime(best)}`, x + 14, y + 92, 12, '#7ee787');
    else label(ctx, `Par ${fmtTime(track.def.par)}`, x + 14, y + 92, 12, '#6b7280');
    ctx.restore();
    ui.buttons.push({ id: `track-${track.def.id}`, x, y, w: cellW, h: cellH });
  }
}

/** Car select: six machines with stat bars and prices. */
export function drawCarSelect(ctx, ui, save) {
  menuShell(ctx, 'CHOOSE YOUR MACHINE', 'Each car drives differently — pick for the circuit ahead.');
  const cellW = 360;
  const cellH = 128;
  for (let i = 0; i < CARS.length; i++) {
    const car = CARS[i];
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 64 + col * (cellW + 20);
    const y = 180 + row * (cellH + 20);
    const owned = save.owned.includes(car.id);
    const selected = save.carId === car.id;
    ctx.save();
    ctx.fillStyle = selected ? 'rgba(245,197,66,0.16)' : 'rgba(255,255,255,0.07)';
    roundRect(ctx, x, y, cellW, cellH, 12);
    ctx.fill();
    ctx.strokeStyle = selected ? '#f5c542' : 'rgba(255,255,255,0.14)';
    ctx.lineWidth = selected ? 2.5 : 1.5;
    ctx.stroke();
    // Colour chip.
    ctx.fillStyle = car.body;
    roundRect(ctx, x + 14, y + 14, 44, 30, 6);
    ctx.fill();
    label(ctx, car.name, x + 70, y + 26, 19, '#f2f2f2');
    label(ctx, car.maker, x + 70, y + 48, 12, '#9aa3b2');
    const bars = [
      ['SPD', car.topSpeed / 640],
      ['ACC', car.accel / 430],
      ['GRIP', car.grip / 1.12],
    ];
    bars.forEach(([name, v], k) => {
      const bx = x + 14;
      const by = y + 62 + k * 16;
      label(ctx, name, bx, by + 5, 10, '#9aa3b2');
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(bx + 38, by, 150, 8);
      ctx.fillStyle = '#7ee787';
      ctx.fillRect(bx + 38, by, 150 * Math.min(1, v), 8);
    });
    label(ctx, owned ? (selected ? 'SELECTED' : 'OWNED') : `${car.price} credits`, x + cellW - 14, y + 26, 14, owned ? '#7ee787' : '#ffd166', 'right', 800);
    label(ctx, car.blurb, x + 14, y + cellH - 12, 11, '#9aa3b2');
    ctx.restore();
    ui.buttons.push({ id: `car-${car.id}`, x, y, w: cellW, h: cellH });
  }
  button(ctx, ui, 'back-title', 64, VIEW_H - 70, 160, 46, '← Back');
  button(ctx, ui, 'to-garage', 240, VIEW_H - 70, 200, 46, 'Garage & Upgrades');
  button(ctx, ui, 'race-start', 940, VIEW_H - 70, 276, 46, 'START RACE →', { accent: true });
}

/** Garage: upgrade the selected car with credits. */
export function drawGarage(ctx, ui, save) {
  const car = CARS.find((c) => c.id === save.carId);
  const ups = save.upgrades[car.id] || {};
  menuShell(ctx, 'GARAGE', `${car.name} · ${car.maker} — spend credits, go faster.`);
  label(ctx, `${save.credits} credits`, 64, 160, 26, '#ffd166', 'left', 800);
  label(ctx, 'Switch car:', 64, 200, 16, '#9aa3b2');
  CARS.forEach((c, i) => {
    button(ctx, ui, `garage-car-${c.id}`, 64 + i * 185, 216, 170, 40, `${save.owned.includes(c.id) ? '' : '🔒 '}${c.name}`, { accent: save.carId === c.id });
  });
  let y = 290;
  for (const u of UPGRADES) {
    const lvl = ups[u.id] ?? 0;
    const maxed = lvl >= 3;
    const cost = maxed ? 0 : [200, 450, 800][lvl];
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    roundRect(ctx, 64, y, 800, 64, 12);
    ctx.fill();
    label(ctx, u.name, 84, y + 24, 19, '#f2f2f2');
    label(ctx, u.desc, 84, y + 46, 13, '#9aa3b2');
    for (let p = 0; p < 3; p++) {
      ctx.fillStyle = p < lvl ? '#f5c542' : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(420 + p * 26, y + 32, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    button(ctx, ui, `upgrade-${u.id}`, 700, y + 12, 140, 40, maxed ? 'MAXED' : `Buy · ${cost}`, { disabled: maxed || save.credits < cost });
    y += 78;
  }
  const stats = carStats(car, ups);
  label(ctx, `Top speed ${Math.round(stats.topSpeed * 0.62)} km/h · Accel ${Math.round(stats.accel)} · Grip ${stats.grip.toFixed(2)} · Nitro ×${stats.nitro}`, 64, y + 20, 15, '#7ee787');
  button(ctx, ui, 'back-title', 64, VIEW_H - 70, 160, 46, '← Back');
}

/** Championship standings table. */
export function drawStandings(ctx, ui, save, table) {
  menuShell(ctx, 'CHAMPIONSHIP STANDINGS', `After ${save.champ.roundsDone.length} of 12 rounds — 25 points for a win.`);
  let y = 180;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  roundRect(ctx, 64, 160, 700, 46 + table.length * 44, 12);
  ctx.fill();
  label(ctx, 'POS', 90, 184, 14, '#9aa3b2');
  label(ctx, 'DRIVER', 170, 184, 14, '#9aa3b2');
  label(ctx, 'POINTS', 660, 184, 14, '#9aa3b2', 'right');
  table.forEach((row, i) => {
    const ry = 210 + i * 44;
    label(ctx, String(i + 1), 90, ry + 12, 18, i === 0 ? '#ffd166' : '#f2f2f2', 'left', 800);
    label(ctx, row.name + (row.name === 'You' ? '  ← you' : ''), 170, ry + 12, 18, row.name === 'You' ? '#ffd166' : '#f2f2f2');
    label(ctx, String(row.points), 660, ry + 12, 18, '#f2f2f2', 'right', 800);
  });
  ctx.restore();
  if (save.champ.roundsDone.length >= 12) {
    label(ctx, table[0].name === 'You' ? '🏆 CHAMPION! You won the Apex Velocity GP!' : `${table[0].name} takes the championship.`, 64, 210 + table.length * 44 + 60, 22, '#ffd166', 'left', 800);
  }
  button(ctx, ui, 'back-title', 64, VIEW_H - 70, 160, 46, '← Back');
  button(ctx, ui, 'mode-champ', 240, VIEW_H - 70, 260, 46, 'Continue Championship →', { accent: save.champ.roundsDone.length < 12 });
}

/** How to play. */
export function drawHowTo(ctx, ui) {
  menuShell(ctx, 'HOW TO PLAY', 'Three laps, six rivals, one finish line that means something.');
  const lines = [
    ['DRIVE', 'W / ↑ accelerate · S / ↓ brake & reverse · A D / ← → steer · Space handbrake'],
    ['NITRO', 'Shift (or N) fires a boost — grab the orange pads on the road to refill.'],
    ['OFF TRACK', 'Grass, sand and snow drag you down to half speed. Stay on the black stuff.'],
    ['LAPS', 'Cross the checkered line after 3 laps. The position board is live — pass them all.'],
    ['MODES', 'Championship: 12 rounds, points for places 1–7. Single race: one circuit.'],
    ['TIME TRIAL', 'Alone against the clock. Beat the par time to earn a medal.'],
    ['GARAGE', 'Win credits, buy cars and upgrades: engine, tyres, aero, nitro tank.'],
    ['RESET', 'Press R if you spin off or face the wrong way — you rejoin on the road.'],
  ];
  let y = 190;
  for (const [head, text] of lines) {
    label(ctx, head, 64, y, 17, '#f5c542', 'left', 800);
    label(ctx, text, 220, y, 16, '#f2f2f2');
    y += 44;
  }
  button(ctx, ui, 'back-title', 64, VIEW_H - 70, 160, 46, '← Back');
}

/** Results / podium screen after a race. */
export function drawResults(ctx, ui, result) {
  menuShell(ctx, result.place === 1 ? '🏆 VICTORY!' : `${placeText(result.place).toUpperCase()} PLACE`, `${result.trackName} · ${result.modeLabel}`);
  label(ctx, `You finished ${placeText(result.place)} of ${result.total}`, 64, 160, 22, '#f2f2f2');
  label(ctx, `+${result.credits} credits`, 64, 196, 22, '#ffd166', 'left', 800);
  if (result.medal) label(ctx, `Medal earned: ${result.medal.toUpperCase()}`, 64, 226, 20, '#ffd166');
  label(ctx, `Total time ${fmtTime(result.totalTime)}   Best lap ${fmtTime(result.bestLap)}`, 64, 258, 17, '#9aa3b2');
  // Finishing order.
  let y = 300;
  label(ctx, 'FINISHING ORDER', 64, y, 15, '#9aa3b2');
  y += 30;
  result.order.forEach((row, i) => {
    label(ctx, `${i + 1}. ${row.name}`, 64, y, 17, row.name === 'You' ? '#ffd166' : '#f2f2f2');
    label(ctx, row.time > 0 ? fmtTime(row.time) : '—', 560, y, 17, '#9aa3b2', 'right');
    y += 28;
  });
  button(ctx, ui, 'results-menu', 64, VIEW_H - 70, 160, 46, '← Menu');
  button(ctx, ui, 'results-replay', 240, VIEW_H - 70, 160, 46, 'Replay');
  if (result.nextLabel) button(ctx, ui, 'results-next', 416, VIEW_H - 70, 360, 46, result.nextLabel, { accent: true, small: true });
}

/** Pause overlay. */
export function drawPaused(ctx, ui) {
  ctx.save();
  ctx.fillStyle = 'rgba(8,10,16,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  label(ctx, 'PAUSED', VIEW_W / 2, 220, 44, '#f2f2f2', 'center', 800);
  label(ctx, 'Esc resume · R reset to track', VIEW_W / 2, 268, 16, '#9aa3b2', 'center');
  button(ctx, ui, 'pause-resume', VIEW_W / 2 - 130, 310, 260, 52, 'Resume', { accent: true });
  button(ctx, ui, 'pause-restart', VIEW_W / 2 - 130, 376, 260, 52, 'Restart Race');
  button(ctx, ui, 'pause-quit', VIEW_W / 2 - 130, 442, 260, 52, 'Quit to Menu');
  ctx.restore();
}
