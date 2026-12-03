// shots.js — staging for screenshots (?shot=title|race|garage|results, with &seed=N).
// A shot never edits the game: it builds a real race with the same constructor the
// player uses, drives it with the AI for a few seconds so the cars are spread out
// mid-race with real positions and lap times, then paints it twice and sets
// window.__shotReady so the screenshot script knows the frame is settled.
// The title and garage shots are the menu screens themselves; the results shot is a
// finished race rendered by the results screen with a representative finishing order.

import { STEP } from './config.js';
import { createAiDriver, aiInput } from './ai.js';
import { stepCar, collideCars, resetToTrack } from './physics.js';

/** Advance a race's cars for `seconds` with every driver AI-controlled. */
export function simulateRace(race, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let s = 0; s < steps; s++) {
    race.time += STEP;
    for (const racer of race.racers) {
      if (racer.car.finished) continue;
      const input = aiInput(racer.ai, racer.car, race.track, STEP, race.racers[0].car.progress, race.racers.map((r) => r.car));
      const events = stepCar(racer.car, input, race.track, STEP, race.track.def.grip);
      // Marshal's rescue, as in the live game.
      if (racer.car.offTrack) {
        racer.rescue = (racer.rescue ?? 0) + STEP;
        if (racer.rescue > 2.5) {
          resetToTrack(racer.car, race.track);
          racer.rescue = 0;
        }
      } else {
        racer.rescue = 0;
      }
      for (const ev of events) {
        if (ev === 'lap' && racer.car.lap >= 1 && racer.car.lap <= 3) {
          const lt = race.time - racer.car.lapStart;
          racer.car.lapStart = race.time;
          racer.car.lastLap = lt;
          if (!racer.car.bestLap || lt < racer.car.bestLap) racer.car.bestLap = lt;
          racer.car.lapTimes.push(lt);
        }
      }
    }
    for (let i = 0; i < race.racers.length; i++) {
      for (let j = i + 1; j < race.racers.length; j++) {
        collideCars(race.racers[i].car, race.racers[j].car);
      }
    }
    // Finish any car that completed its laps during the simulation.
    for (const racer of race.racers) {
      if (!racer.car.finished && racer.car.lap >= 3) {
        racer.car.finished = true;
        racer.car.finishTime = race.time;
      }
    }
  }
}

/** A representative finishing order for the results screenshot. */
export function demoResult(trackName) {
  return {
    place: 1,
    total: 7,
    trackName,
    modeLabel: 'CHAMPIONSHIP · ROUND 1',
    credits: 500,
    medal: 'gold',
    totalTime: 167.482,
    bestLap: 54.921,
    order: [
      { name: 'You', time: 167.482 },
      { name: 'Vera Kestrel', time: 169.104 },
      { name: 'Marco Tundra', time: 171.338 },
      { name: 'Ivy Chen', time: 174.902 },
      { name: 'Dario Flint', time: 178.415 },
      { name: 'Sana Okafor', time: 182.077 },
      { name: 'Rex Marlowe', time: 186.540 },
    ],
    nextLabel: 'Next: Harbor Street GP →',
  };
}
