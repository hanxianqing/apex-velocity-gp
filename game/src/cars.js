// cars.js — the six machines of the Apex Velocity GP garage. Each car is a distinct
// driving personality: top speed, acceleration, grip and nitro capacity trade against
// each other, and upgrades (engine / tyres / aero / nitro) raise them in the garage.
// Nothing here is copied from a real marque: names, shapes and colours are invented.

/**
 * A car definition.
 *  topSpeed: world units per second at full tilt (a lap is ~6000 units).
 *  accel: units/s^2.  grip: lateral grip factor (1.0 is neutral).
 *  nitro: how many nitro charges it carries into a race.
 *  price: credits to unlock (0 = owned from the start).
 *  body: canvas colour of the shell.  trim: accent colour.  shape: silhouette id.
 */
export const CARS = [
  {
    id: 'comet', name: 'Comet S', maker: 'Vela Works', price: 0,
    topSpeed: 560, accel: 340, grip: 1.0, nitro: 2,
    body: '#e5484d', trim: '#ffd166', shape: 'coupe',
    blurb: 'The balanced all-rounder. Quick everywhere, brilliant nowhere.',
  },
  {
    id: 'falcon', name: 'Falcon GT', maker: 'AeroKite', price: 600,
    topSpeed: 640, accel: 290, grip: 0.96, nitro: 2,
    body: '#2f6fed', trim: '#e8f1ff', shape: 'gt',
    blurb: 'A missile on the straights — but it wakes up slowly.',
  },
  {
    id: 'badger', name: 'Badger X', maker: 'Torq & Sons', price: 600,
    topSpeed: 520, accel: 430, grip: 1.04, nitro: 2,
    body: '#f5a623', trim: '#1c1c22', shape: 'hatch',
    blurb: 'Leaps out of every corner. Runs out of breath on long straights.',
  },
  {
    id: 'viper', name: 'Viper R', maker: 'Serpentine', price: 900,
    topSpeed: 575, accel: 350, grip: 1.12, nitro: 2,
    body: '#22c55e', trim: '#0b3d1e', shape: 'openwheel',
    blurb: 'Corners like it is on rails. Brake late, trust the tyres.',
  },
  {
    id: 'aurora', name: 'Aurora L', maker: 'Northlight', price: 900,
    topSpeed: 585, accel: 330, grip: 1.0, nitro: 4,
    body: '#a855f7', trim: '#f0abfc', shape: 'coupe',
    blurb: 'Carries twice the nitro. Races are won on the straights you choose.',
  },
  {
    id: 'phantom', name: 'Phantom Z', maker: 'Vela Works', price: 1600,
    topSpeed: 625, accel: 390, grip: 1.08, nitro: 3,
    body: '#111827', trim: '#e5484d', shape: 'gt',
    blurb: 'The championship car. Fast, sharp, and expensive for a reason.',
  },
];

/** The four upgrade lines, each with three levels over the stock car. */
export const UPGRADES = [
  { id: 'engine', name: 'Engine', desc: '+8% top speed per level', stat: 'topSpeed', per: 1.08 },
  { id: 'tyres', name: 'Tyres', desc: '+6% grip per level', stat: 'grip', per: 1.06 },
  { id: 'aero', name: 'Aero', desc: '+6% acceleration per level', stat: 'accel', per: 1.06 },
  { id: 'nitro', name: 'Nitro Tank', desc: '+1 nitro charge per level', stat: 'nitro', per: 1 },
];

/** Effective stats of a car with an upgrade map {engine: 0..3, ...} applied. */
export function carStats(car, upgrades = {}) {
  const s = { topSpeed: car.topSpeed, accel: car.accel, grip: car.grip, nitro: car.nitro };
  for (const u of UPGRADES) {
    const lvl = upgrades[u.id] ?? 0;
    if (u.id === 'nitro') s.nitro = car.nitro + lvl;
    else s[u.stat] = car[u.stat] * Math.pow(u.per, lvl);
  }
  return s;
}

/** Look a car up by id. */
export function carById(id) {
  return CARS.find((c) => c.id === id) ?? CARS[0];
}

/** The six AI rivals: invented drivers with a skill number (0..1) and a car. */
export const RIVALS = [
  { name: 'Vera Kestrel', skill: 0.94, carId: 'phantom' },
  { name: 'Marco Tundra', skill: 0.88, carId: 'falcon' },
  { name: 'Ivy Chen', skill: 0.82, carId: 'viper' },
  { name: 'Dario Flint', skill: 0.76, carId: 'badger' },
  { name: 'Sana Okafor', skill: 0.70, carId: 'aurora' },
  { name: 'Rex Marlowe', skill: 0.62, carId: 'comet' },
];
