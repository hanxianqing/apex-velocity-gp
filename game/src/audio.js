// audio.js — every sound is synthesised with WebAudio: a two-oscillator engine whose
// pitch follows speed, filtered noise for skids and wind, and short beeps for the
// countdown and the UI. No audio files, no network. Sound starts on the first user
// gesture (browsers require it) and a mute toggle lives on the title screen.

/** Create the sound engine; call ensure() from a user gesture. */
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidSrc = null;
  let skidGain = null;
  let skidFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return;
    started = true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineGain.connect(ctx.destination);
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      engineOsc.connect(engineGain);
      engineOsc.start();
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineOsc2.frequency.value = 30;
      const g2 = ctx.createGain();
      g2.gain.value = 0.4;
      engineOsc2.connect(g2);
      g2.connect(engineGain);
      engineOsc2.start();
      // Skid: looped noise through a band-pass.
      const len = ctx.sampleRate * 1;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      skidSrc = ctx.createBufferSource();
      skidSrc.buffer = buf;
      skidSrc.loop = true;
      skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 900;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSrc.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(ctx.destination);
      skidSrc.start();
    } catch {
      ctx = null;
    }
  }

  function beep(freq, dur, type = 'sine', vol = 0.18) {
    if (!ctx || muted) return;
    try {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + dur);
    } catch {
      /* ignore */
    }
  }

  return {
    ensure,
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      return muted;
    },
    /** Per-frame engine + skid levels: speed01 0..1, skidding bool, racing bool. */
    update(speed01, skidding, racing) {
      if (!ctx || muted) return;
      try {
        if (ctx.state === 'suspended') void ctx.resume();
        const target = racing ? 0.05 + speed01 * 0.075 : 0;
        engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
        const f = 55 + speed01 * 165;
        engineOsc.frequency.setTargetAtTime(f, ctx.currentTime, 0.06);
        engineOsc2.frequency.setTargetAtTime(f * 0.5 + 2, ctx.currentTime, 0.06);
        skidGain.gain.setTargetAtTime(skidding && racing ? 0.06 : 0, ctx.currentTime, 0.05);
      } catch {
        /* ignore */
      }
    },
    count(final) {
      beep(final ? 880 : 440, final ? 0.5 : 0.18, 'sine', final ? 0.25 : 0.18);
    },
    click() {
      beep(660, 0.07, 'triangle', 0.12);
    },
    coin() {
      beep(1320, 0.09, 'sine', 0.14);
      setTimeout(() => beep(1760, 0.12, 'sine', 0.12), 70);
    },
    nitro() {
      if (!ctx || muted) return;
      try {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(180, ctx.currentTime);
        o.frequency.exponentialRampToValueAtTime(720, ctx.currentTime + 0.5);
        g.gain.setValueAtTime(0.1, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
        o.connect(g);
        g.connect(ctx.destination);
        o.start();
        o.stop(ctx.currentTime + 0.6);
      } catch {
        /* ignore */
      }
    },
    fanfare() {
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.22, 'triangle', 0.16), i * 110));
    },
  };
}
