// config.js — the numbers the whole game agrees on: canvas, physics, race rules,
// points and prices. Nothing here reads the network or the DOM.

/** Logical canvas size the game lays itself out for; the canvas scales to fit. */
export const VIEW_W = 1280;
export const VIEW_H = 720;

/** Fixed simulation step, seconds. */
export const STEP = 1 / 60;
/** How far a stalled frame is caught up on, seconds. */
export const MAX_FRAME = 0.25;

/** Road half-width in world units (the road is ~100 units wide). */
export const ROAD_HALF = 52;
/** How many samples a track's centreline is baked into. */
export const TRACK_SAMPLES = 720;
/** Sectors a lap is split into for the progress check. */
export const SECTORS = 8;

/** Standard race length in laps (time trial is also 3 laps). */
export const RACE_LAPS = 3;
/** Racers on the grid, player included. */
export const GRID_SIZE = 7;

/** Championship points for places 1st..7th. */
export const POINTS = [25, 18, 15, 12, 10, 8, 6];

/** Credits: what a race pays, and what the garage charges. */
export const PRIZE_CREDITS = [500, 350, 250, 180, 120, 80, 50];
export const TIME_TRIAL_CREDITS = 150;
export const UPGRADE_COST = [0, 200, 450, 800];

/** localStorage key for the career save. */
export const SAVE_KEY = 'apex-velocity-gp-save-v1';

/** Medal cut-offs: finish place for gold / silver / bronze on a track. */
export const MEDAL_PLACE = { gold: 1, silver: 2, bronze: 3 };

/** Keys the game listens to (also shown on the help screen). */
export const KEYS = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  nitro: ['ShiftLeft', 'ShiftRight', 'KeyN'],
  brake: ['Space'],
  pause: ['Escape', 'KeyP'],
  reset: ['KeyR'],
  confirm: ['Enter', 'Space'],
};
