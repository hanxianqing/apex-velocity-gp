// main.js — boot and the one loop: input is read every frame, the race advances in
// fixed 1/60 s steps, and the renderer paints what is there. The game moves between
// screens — title, mode, cars, garage, standings, how-to, race, results — with pause
// as an overlay on the race.
//
// ?seed=N fixes the AI jitter. ?shot=title|race|garage|results (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot. ?bot=1 lets the AI drive the player's car,
// which is how the race is play-tested headlessly.

import { VIEW_W, VIEW_H, STEP, MAX_FRAME, RACE_LAPS, PRIZE_CREDITS, TIME_TRIAL_CREDITS, GRID_SIZE } from './config.js';
import { createRandom, shuffle } from './random.js';
import { TRACKS, trackById } from './tracks.js';
import { CARS, RIVALS, carById, carStats, UPGRADES } from './cars.js';
import { createCarState, stepCar, collideCars, resetToTrack } from './physics.js';
import { createAiDriver, aiInput } from './ai.js';
import {
  loadSave, storeSave, buyCar, buyUpgrade, recordRace, recordChampAi,
  champTable, fmtTime, placeText,
} from './career.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import {
  drawTrack, drawCar, drawParticles, drawWeather, drawMinimap, drawHud,
  drawCountdown, drawTitle, drawMode, drawCarSelect, drawGarage, drawStandings,
  drawHowTo, drawResults, drawPaused, racePosition, button,
} from './render.js';
import { simulateRace, demoResult } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const botDrive = params.get('bot') === '1';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');
const audio = createAudio();
const save = loadSave();

/** The whole game state in one object. */
const game = {
  screen: 'title',
  paused: false,
  mode: 'champ', // pending mode while choosing track/car
  trackId: 'sunfield',
  round: 0,
  race: null,
  result: null,
  muted: false,
  ui: { buttons: [], hover: null, muted: false },
  timeMs: 0,
};

const input = createInput(canvas, () => audio.ensure());
input.attach();

/** Build a race: grid, cars, AI drivers, countdown. */
export function buildRace(trackId, mode, round) {
  const track = trackById(trackId);
  const carDef = carById(save.carId);
  const playerStats = carStats(carDef, save.upgrades[carDef.id] || {});
  const rng = createRandom(seed);
  const racers = [];
  // Player starts mid-grid (4th): ahead is the fight, behind is the defence.
  const playerSlot = 3;
  const aiSlots = [0, 1, 2, 4, 5, 6];
  const mkRacer = (def, stats, slot, isPlayer, rival) => ({
    car: Object.assign(createCarState(track, slot, stats), { def, number: slot + 1 }),
    def,
    isPlayer,
    rival: rival || null,
    // Every driver gets a brain; the player's is only used in bot mode (?bot=1).
    ai: rival
      ? createAiDriver(rival, seed + RIVALS.indexOf(rival) * 7919)
      : createAiDriver({ name: 'You', skill: 0.85 }, seed + 12345),
  });
  // AI first (slots 0,1,2,4,5,6), player in the middle of the grid.
  RIVALS.forEach((rival, i) => {
    const def = carById(rival.carId);
    const s = carStats(def, {});
    s.topSpeed *= 0.88 + rival.skill * 0.12;
    s.accel *= 0.9 + rival.skill * 0.1;
    s.grip *= 0.92 + rival.skill * 0.08;
    racers.push(mkRacer(def, s, aiSlots[i], false, rival));
  });
  racers.push(mkRacer(carDef, playerStats, playerSlot, true, null));
  // Time trial: the player alone.
  const list = mode === 'time' ? [racers[racers.length - 1]] : racers;
  return {
    track,
    mode,
    round,
    racers: list,
    time: 0,
    countdown: 3.0,
    goFlash: 0,
    lastBeep: 4,
    particles: [],
    cam: { x: list[0].car.x, y: list[0].car.y, scale: 0.85 },
    wrongWay: false,
    wrongWayTimer: 0,
    finishDelay: 0,
    finished: false,
    botDrive,
  };
}

/** Start a race from the current pending mode/track. */
function startRace() {
  game.race = buildRace(game.trackId, game.mode, game.round);
  game.screen = 'race';
  game.paused = false;
  game.result = null;
  setStatus(`Race on ${game.race.track.def.name}. Lap 1 of ${RACE_LAPS}.`);
}

/** Advance one race step. Returns true when the race just ended. */
function stepRace(race, dt) {
  if (race.countdown > 0) {
    const before = Math.ceil(race.countdown);
    race.countdown -= dt;
    const after = Math.ceil(race.countdown);
    if (after < before && after >= 1) {
      audio.count(false);
      race.lastBeep = after;
    }
    if (race.countdown <= 0) {
      race.countdown = 0;
      race.goFlash = 0.9;
      audio.count(true);
    }
    return false;
  }
  if (race.goFlash > 0) race.goFlash -= dt;
  race.time += dt;
  const player = race.racers.find((r) => r.isPlayer);
  const playerProgress = player ? player.car.progress : 0;

  for (const racer of race.racers) {
    if (racer.car.finished) continue;
    let driveInput;
    if (racer.isPlayer) {
      driveInput = race.botDrive
        ? aiInput(racer.ai, racer.car, race.track, dt, racer.car.progress, race.racers.map((r) => r.car))
        : input.drive();
    } else {
      driveInput = aiInput(racer.ai, racer.car, race.track, dt, playerProgress, race.racers.map((r) => r.car));
    }
    const events = stepCar(racer.car, driveInput, race.track, dt, race.track.def.grip);
    for (const ev of events) {
      if (ev === 'lap') {
        const lt = race.time - racer.car.lapStart;
        racer.car.lapStart = race.time;
        racer.car.lastLap = lt;
        if (!racer.car.bestLap || lt < racer.car.bestLap) racer.car.bestLap = lt;
        racer.car.lapTimes.push(lt);
        if (racer.isPlayer) audio.coin();
      } else if (ev === 'nitro' && racer.isPlayer) {
        audio.nitro();
      } else if (ev === 'offtrack' && racer.isPlayer) {
        addParticles(race, racer.car, 'dust', 6);
      }
    }
    // Marshal's rescue: an AI car beached off-road for over 2.5 s is put back on
    // the road. The player has the R key instead — no free rescues for them.
    if (!racer.isPlayer) {
      if (racer.car.offTrack) {
        racer.rescue = (racer.rescue ?? 0) + dt;
        if (racer.rescue > 2.5) {
          resetToTrack(racer.car, race.track);
          racer.rescue = 0;
        }
      } else {
        racer.rescue = 0;
      }
    }
    if (racer.car.skid > 0.3 || (racer.car.offTrack && Math.abs(racer.car.speed) > 120)) {
      addParticles(race, racer.car, racer.car.offTrack ? 'dust' : 'skid', 1);
    }
    if (!racer.car.finished && racer.car.lap >= RACE_LAPS) {
      racer.car.finished = true;
      racer.car.finishTime = race.time;
      if (racer.isPlayer) {
        race.finishDelay = 2.5;
        audio.fanfare();
      }
    }
  }
  // Car-to-car collisions.
  for (let i = 0; i < race.racers.length; i++) {
    for (let j = i + 1; j < race.racers.length; j++) {
      if (collideCars(race.racers[i].car, race.racers[j].car)) {
        addParticles(race, race.racers[i].car, 'spark', 4);
      }
    }
  }
  // Wrong way: progress shrinking while moving.
  if (player) {
    if (player.car.speed > 60 && player.car.progress < (player.prevProgress ?? player.car.progress) - 1) {
      race.wrongWayTimer += dt;
    } else {
      race.wrongWayTimer = 0;
    }
    player.prevProgress = player.car.progress;
    race.wrongWay = race.wrongWayTimer > 1.2;
  }
  // Particles age out.
  for (const p of race.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  race.particles = race.particles.filter((p) => p.life > 0);
  if (race.particles.length > 400) race.particles.splice(0, race.particles.length - 400);

  // The race ends shortly after the player finishes (or when everyone does).
  if (race.finishDelay > 0) {
    race.finishDelay -= dt;
    if (race.finishDelay <= 0) return true;
  }
  return false;
}

/** Drop a few particles at a car's rear wheels. */
function addParticles(race, car, kind, count) {
  const rng = createRandom((Math.random() * 1e9) | 0);
  for (let i = 0; i < count; i++) {
    const back = -20;
    const bx = car.x + Math.cos(car.angle) * back + rng.range(-8, 8);
    const by = car.y + Math.sin(car.angle) * back + rng.range(-8, 8);
    race.particles.push({
      kind,
      x: bx,
      y: by,
      vx: rng.range(-30, 30),
      vy: rng.range(-30, 30),
      size: rng.range(3, 9),
      life: kind === 'skid' ? 2.5 : 0.9,
      maxLife: kind === 'skid' ? 2.5 : 0.9,
    });
  }
}

/** Settle a finished race into a results object and record it in the career. */
function finishRace(race) {
  const player = race.racers.find((r) => r.isPlayer);
  const order = race.racers
    .slice()
    .sort((a, b) => {
      const ta = a.car.finished ? a.car.finishTime : race.time + 9999 - a.car.progress / 100;
      const tb = b.car.finished ? b.car.finishTime : race.time + 9999 - b.car.progress / 100;
      return ta - tb;
    });
  const place = order.indexOf(player) + 1;
  const totalTime = player.car.finished ? player.car.finishTime : race.time;
  let creditsEarned;
  let medal = null;
  if (race.mode === 'time') {
    const par = race.track.def.par;
    medal = totalTime <= par ? 'gold' : totalTime <= par * 1.12 ? 'silver' : totalTime <= par * 1.3 ? 'bronze' : null;
    creditsEarned = medal ? TIME_TRIAL_CREDITS : 50;
  } else {
    creditsEarned = PRIZE_CREDITS[place - 1] ?? 50;
  }
  const recorded = recordRace(save, {
    trackId: race.track.def.id,
    place,
    creditsEarned,
    bestLap: player.car.bestLap,
    totalTime,
    mode: race.mode,
    champRound: race.mode === 'champ' ? race.round : undefined,
  });
  if (race.mode === 'champ') {
    const standings = order.map((r, i) => [r.isPlayer ? 'You' : r.rival.name, i + 1]);
    recordChampAi(save, race.round, standings);
  }
  if (race.mode !== 'time') medal = recorded;
  const nextRound = (race.round + 1) % TRACKS.length;
  game.result = {
    place,
    total: race.racers.length,
    trackName: race.track.def.name,
    modeLabel:
      race.mode === 'champ'
        ? `CHAMPIONSHIP · ROUND ${race.round + 1}`
        : race.mode === 'time'
          ? 'TIME TRIAL'
          : 'SINGLE RACE',
    credits: creditsEarned,
    medal,
    totalTime,
    bestLap: player.car.bestLap,
    order: order.map((r) => ({
      name: r.isPlayer ? 'You' : r.rival.name,
      time: r.car.finished ? r.car.finishTime : 0,
    })),
    nextLabel:
      race.mode === 'champ' && save.champ.roundsDone.length < TRACKS.length
        ? `Next: ${TRACKS[nextRound].def.name} →`
        : null,
    nextRound,
  };
  game.screen = 'results';
  setStatus(`Finished ${placeText(place)} on ${race.track.def.name}.`);
}

/** Resize the canvas to the window while keeping the 1280x720 layout. */
function fitCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = VIEW_W * dpr;
  canvas.height = VIEW_H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/** Draw the current screen. */
function render() {
  const ui = game.ui;
  ui.buttons = [];
  ui.muted = game.muted;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  if (game.screen === 'race' || game.screen === 'results') {
    renderRace();
    if (game.screen === 'results' && game.result) drawResults(ctx, ui, game.result);
    if (game.paused) drawPaused(ctx, ui);
    return;
  }
  if (game.screen === 'title') drawTitle(ctx, ui, save);
  else if (game.screen === 'mode') drawMode(ctx, ui, game.mode, save, TRACKS);
  else if (game.screen === 'cars') drawCarSelect(ctx, ui, save);
  else if (game.screen === 'garage') drawGarage(ctx, ui, save);
  else if (game.screen === 'standings') drawStandings(ctx, ui, save, champTable(save));
  else if (game.screen === 'howto') drawHowTo(ctx, ui);
}

/** Draw the race world, cars and HUD with the follow camera. */
function renderRace() {
  const race = game.race;
  if (!race) return;
  const player = race.racers.find((r) => r.isPlayer);
  const cam = race.cam;
  // Camera chases the player, clamped inside the track bounds.
  const vw = VIEW_W / cam.scale;
  const vh = VIEW_H / cam.scale;
  cam.x += (player.car.x - cam.x) * 0.12;
  cam.y += (player.car.y - cam.y) * 0.12;
  const b = race.track.bounds;
  cam.x = Math.max(b.minX + vw / 2, Math.min(b.maxX - vw / 2, cam.x));
  cam.y = Math.max(b.minY + vh / 2, Math.min(b.maxY - vh / 2, cam.y));
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);
  drawTrack(ctx, race.track, cam);
  drawParticles(ctx, race.particles);
  const night = race.track.def.time === 'night';
  // Draw back-markers first so the leaders paint over them.
  const sorted = race.racers.slice().sort((a, b) => a.car.progress - b.car.progress);
  for (const r of sorted) drawCar(ctx, r.car, r.isPlayer, night);
  drawWeather(ctx, race.track, game.timeMs, cam);
  ctx.restore();
  // Speed lines while the player's nitro burns.
  if (player.car.nitroActive > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    const rng = createRandom((game.timeMs / 16) | 0);
    for (let i = 0; i < 14; i++) {
      const y = rng.range(0, VIEW_H);
      const x = rng.range(0, VIEW_W);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 90, y);
      ctx.stroke();
    }
    ctx.restore();
  }
  drawMinimap(ctx, race);
  drawHud(ctx, race);
  drawCountdown(ctx, race);
  if (race.goFlash > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, race.goFlash * 2);
    labelBig('GO!', '#7ee787');
    ctx.restore();
  }
}

function labelBig(text, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = '800 72px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, VIEW_W / 2, 340);
  ctx.restore();
}

/** Announce a screen change for screen readers. */
function setStatus(text) {
  status.textContent = text;
}

/** Handle one clicked button id. */
function handleButton(id) {
  audio.click();
  if (id === 'back-title') {
    game.screen = 'title';
    setStatus('Apex Velocity GP. Choose a mode.');
    return;
  }
  if (id.startsWith('track-')) {
    game.trackId = id.slice('track-'.length);
    game.round = TRACKS.findIndex((t) => t.def.id === game.trackId);
    game.screen = 'cars';
    return;
  }
  if (id.startsWith('car-')) {
    const carId = id.slice('car-'.length);
    const car = carById(carId);
    if (save.owned.includes(carId)) {
      save.carId = carId;
      storeSave(save);
    } else if (buyCar(save, carId)) {
      save.carId = carId;
      audio.coin();
    }
    return;
  }
  if (id.startsWith('garage-car-')) {
    const carId = id.slice('garage-car-'.length);
    if (save.owned.includes(carId)) {
      save.carId = carId;
      storeSave(save);
    }
    return;
  }
  if (id.startsWith('upgrade-')) {
    const upId = id.slice('upgrade-'.length);
    const ups = save.upgrades[save.carId] || {};
    const lvl = ups[upId] ?? 0;
    if (lvl < 3) {
      const cost = [200, 450, 800][lvl];
      if (buyUpgrade(save, save.carId, upId, cost)) audio.coin();
    }
    return;
  }
  switch (id) {
    case 'mode-champ':
      game.mode = 'champ';
      game.screen = 'mode';
      break;
    case 'mode-single':
      game.mode = 'single';
      game.screen = 'mode';
      break;
    case 'mode-time':
      game.mode = 'time';
      game.screen = 'mode';
      break;
    case 'garage':
      game.screen = 'garage';
      break;
    case 'standings':
      game.screen = 'standings';
      break;
    case 'howto':
      game.screen = 'howto';
      break;
    case 'to-garage':
      game.screen = 'garage';
      break;
    case 'race-start':
      startRace();
      break;
    case 'results-menu':
      game.screen = 'title';
      game.race = null;
      break;
    case 'results-replay':
      startRace();
      break;
    case 'results-next':
      if (game.result) {
        game.trackId = TRACKS[game.result.nextRound].def.id;
        game.round = game.result.nextRound;
        game.mode = 'champ';
        game.screen = 'cars';
      }
      break;
    case 'pause-resume':
      game.paused = false;
      break;
    case 'pause-restart':
      game.paused = false;
      startRace();
      break;
    case 'pause-quit':
      game.paused = false;
      game.screen = 'title';
      game.race = null;
      break;
    default:
      break;
  }
}

/** Dispatch clicks against the buttons the last render registered. */
function dispatchClicks(clicks) {
  for (const c of clicks) {
    for (const b of game.ui.buttons) {
      if (!b.disabled && c.x >= b.x && c.x <= b.x + b.w && c.y >= b.y && c.y <= b.y + b.h) {
        handleButton(b.id);
        break;
      }
    }
  }
}

let lastTs = 0;
let acc = 0;
let pauseEdge = false;
let resetEdge = false;
let muteEdge = false;

/** The frame loop. */
function frame(ts) {
  const now = ts || 0;
  const dtMs = Math.min(250, now - (lastTs || now));
  lastTs = now;
  game.timeMs += dtMs;
  const dt = dtMs / 1000;

  // Mute toggle works on every screen.
  if (input.down('KeyM') && !muteEdge) {
    muteEdge = true;
    game.muted = audio.toggleMute();
  }
  if (!input.down('KeyM')) muteEdge = false;

  if (game.screen === 'race' && !game.paused) {
    if (input.pausedPressed() && !pauseEdge) {
      pauseEdge = true;
      game.paused = true;
      audio.update(0, false, false);
    }
    if (input.resetPressed() && !resetEdge) {
      resetEdge = true;
      const player = game.race.racers.find((r) => r.isPlayer);
      if (player) resetToTrack(player.car, game.race.track);
    }
    acc += dt;
    let guard = 0;
    while (acc >= STEP && guard < 8) {
      const ended = stepRace(game.race, STEP);
      acc -= STEP;
      guard++;
      if (ended) {
        finishRace(game.race);
        acc = 0;
        break;
      }
    }
    if (guard >= 8) acc = 0;
    const player = game.race.racers.find((r) => r.isPlayer);
    if (player) {
      audio.update(Math.min(1, Math.abs(player.car.speed) / player.car.stats.topSpeed), player.car.skid > 0.3, true);
    }
  } else {
    audio.update(0, false, false);
  }
  if (!input.pausedPressed()) pauseEdge = false;
  if (!input.resetPressed()) resetEdge = false;

  render();
  dispatchClicks(input.takeClicks());
  if (game.screen === 'race' && game.paused && input.pausedPressed() && !pauseEdge) {
    pauseEdge = true;
    game.paused = false;
  }
  window.requestAnimationFrame(frame);
}

/** Stage a screenshot scene (?shot=...). */
function stageShot() {
  if (shot === 'title') {
    game.screen = 'title';
  } else if (shot === 'garage') {
    game.screen = 'garage';
  } else if (shot === 'results') {
    game.screen = 'results';
    game.race = buildRace('sunfield', 'champ', 0);
    game.result = demoResult('Sunfield Circuit');
  } else if (shot === 'race') {
    game.screen = 'race';
    game.race = buildRace('sunfield', 'single', 0);
    game.race.botDrive = true;
    game.race.countdown = 0;
    simulateRace(game.race, 14);
    // Settle the camera on the player before the first paint.
    const player = game.race.racers.find((r) => r.isPlayer);
    game.race.cam.x = player.car.x;
    game.race.cam.y = player.car.y;
  }
  // Paint twice, then signal readiness.
  render();
  render();
  window.__shotReady = true;
}

fitCanvas();
window.addEventListener('resize', fitCanvas);
// Exposed for headless play-testing only: the live game state.
window.__game = game;
if (shot) {
  stageShot();
} else {
  setStatus('Apex Velocity GP. Choose a mode.');
  window.requestAnimationFrame(frame);
}
