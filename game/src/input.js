// input.js — keyboard and mouse, read fresh every frame. Keys are tracked by code
// so WASD and arrows are interchangeable; the mouse reports clicks in canvas
// coordinates for the menu buttons, and the audio unlock happens on first input.

import { KEYS } from './config.js';

/** Create the input state for a canvas; attach() wires the listeners. */
export function createInput(canvas, onFirstGesture) {
  const keys = new Set();
  const clicks = [];
  let unlocked = false;

  function unlock() {
    if (!unlocked) {
      unlocked = true;
      if (onFirstGesture) onFirstGesture();
    }
  }

  function keyDown(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    unlock();
  }
  function keyUp(e) {
    keys.delete(e.code);
  }
  function blur() {
    keys.clear();
  }
  function mouseDown(e) {
    unlock();
    const r = canvas.getBoundingClientRect();
    clicks.push({
      x: ((e.clientX - r.left) / r.width) * canvas.width,
      y: ((e.clientY - r.top) / r.height) * canvas.height,
    });
  }

  return {
    attach() {
      window.addEventListener('keydown', keyDown);
      window.addEventListener('keyup', keyUp);
      window.addEventListener('blur', blur);
      canvas.addEventListener('mousedown', mouseDown);
    },
    detach() {
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', blur);
      canvas.removeEventListener('mousedown', mouseDown);
    },
    down(code) {
      return keys.has(code);
    },
    anyOf(list) {
      return list.some((c) => keys.has(c));
    },
    /** Driving input for this frame. */
    drive() {
      return {
        throttle: this.anyOf(KEYS.up) ? 1 : 0,
        brake: this.anyOf(KEYS.down),
        steer: (this.anyOf(KEYS.left) ? -1 : 0) + (this.anyOf(KEYS.right) ? 1 : 0),
        nitro: this.anyOf(KEYS.nitro),
        handbrake: this.anyOf(KEYS.brake),
      };
    },
    pausedPressed() {
      return this.anyOf(KEYS.pause);
    },
    resetPressed() {
      return this.anyOf(KEYS.reset);
    },
    confirmPressed() {
      return this.anyOf(KEYS.confirm);
    },
    /** Consume and return the clicks since the last frame. */
    takeClicks() {
      const out = clicks.splice(0, clicks.length);
      return out;
    },
    clearKeys() {
      keys.clear();
    },
  };
}
