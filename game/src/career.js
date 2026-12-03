// career.js — the career save: credits, owned cars, upgrades, medals, best laps and
// the championship table. Kept in localStorage as one JSON object; a missing or
// corrupt save starts a fresh career instead of crashing the game.

import { SAVE_KEY, POINTS } from './config.js';
import { carById } from './cars.js';

/** A brand-new career. */
export function freshSave() {
  return {
    version: 1,
    credits: 400,
    carId: 'comet',
    owned: ['comet'],
    upgrades: { comet: {} },
    medals: {}, // trackId -> 'gold' | 'silver' | 'bronze'
    bestLap: {}, // trackId -> seconds
    bestTotal: {}, // trackId -> seconds
    wins: 0,
    races: 0,
    // Championship: points per driver name per round, and rounds done.
    champ: { points: {}, roundsDone: [] },
    timeTrialMedals: {},
  };
}

/** Load the save, or a fresh one when there is none / it is unreadable. */
export function loadSave() {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return freshSave();
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || data.version !== 1) return freshSave();
    const s = freshSave();
    return { ...s, ...data, champ: { ...s.champ, ...(data.champ || {}) } };
  } catch {
    return freshSave();
  }
}

/** Persist the save; a failure (private mode) is silent, never fatal. */
export function storeSave(save) {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    /* storage unavailable — the career simply does not persist */
  }
}

/** Credits the player holds. */
export function credits(save) {
  return save.credits;
}

/** Buy a car; returns true when the purchase went through. */
export function buyCar(save, carId) {
  const car = carById(carId);
  if (save.owned.includes(carId)) return true;
  if (save.credits < car.price) return false;
  save.credits -= car.price;
  save.owned.push(carId);
  if (!save.upgrades[carId]) save.upgrades[carId] = {};
  storeSave(save);
  return true;
}

/** Buy the next level of an upgrade for a car; returns true on success. */
export function buyUpgrade(save, carId, upgradeId, cost) {
  const ups = (save.upgrades[carId] = save.upgrades[carId] || {});
  const lvl = ups[upgradeId] ?? 0;
  if (lvl >= 3) return false;
  if (save.credits < cost) return false;
  save.credits -= cost;
  ups[upgradeId] = lvl + 1;
  storeSave(save);
  return true;
}

/** Record a race result: credits, medal, best lap/total, championship points. */
export function recordRace(save, { trackId, place, creditsEarned, bestLap, totalTime, mode, champRound }) {
  save.races += 1;
  if (place === 1) save.wins += 1;
  save.credits += creditsEarned;
  const medal = place === 1 ? 'gold' : place === 2 ? 'silver' : place === 3 ? 'bronze' : null;
  if (medal && mode !== 'time') {
    const rank = { gold: 3, silver: 2, bronze: 1 };
    const old = save.medals[trackId];
    if (!old || rank[medal] > rank[old]) save.medals[trackId] = medal;
  }
  if (bestLap > 0 && (!save.bestLap[trackId] || bestLap < save.bestLap[trackId])) {
    save.bestLap[trackId] = bestLap;
  }
  if (totalTime > 0 && (!save.bestTotal[trackId] || totalTime < save.bestTotal[trackId])) {
    save.bestTotal[trackId] = totalTime;
  }
  if (mode === 'champ' && typeof champRound === 'number') {
    const pts = POINTS[place - 1] ?? 0;
    const champ = save.champ;
    champ.points.You = (champ.points.You ?? 0) + pts;
    if (!champ.roundsDone.includes(champRound)) champ.roundsDone.push(champRound);
  }
  storeSave(save);
  return medal;
}

/** Record AI championship points for a round (the table needs the whole field). */
export function recordChampAi(save, round, standings) {
  const champ = save.champ;
  for (const [name, place] of standings) {
    if (name === 'You') continue;
    champ.points[name] = (champ.points[name] ?? 0) + (POINTS[place - 1] ?? 0);
  }
  storeSave(save);
}

/** Championship table: every driver with points, best first. */
export function champTable(save) {
  const names = ['You', 'Vera Kestrel', 'Marco Tundra', 'Ivy Chen', 'Dario Flint', 'Sana Okafor', 'Rex Marlowe'];
  return names
    .map((name) => ({ name, points: save.champ.points[name] ?? 0 }))
    .sort((a, b) => b.points - a.points);
}

/** How many tracks hold a medal, for the title screen's trophy line. */
export function medalCount(save) {
  return Object.keys(save.medals).length;
}

/** Format seconds as m:ss.mmm — the clock the HUD and results share. */
export function fmtTime(sec) {
  if (!sec || !isFinite(sec)) return '--:--.---';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

/** Ordinal for a place: 1st, 2nd, 3rd, 4th… */
export function placeText(place) {
  if (place === 1) return '1st';
  if (place === 2) return '2nd';
  if (place === 3) return '3rd';
  return `${place}th`;
}
