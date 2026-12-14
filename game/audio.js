'use strict';
/* Tiny WebAudio synth: no files, no network. Every sound is generated. */

const Sound = {
  ctx: null,
  enabled: true,
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  tone(freq, dur, type, gain, slideTo) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    amp.gain.setValueAtTime(gain || 0.08, ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  },
  select() { this.tone(660, 0.07, 'triangle', 0.05); },
  move() { this.tone(330, 0.12, 'sine', 0.05, 440); },
  hit() { this.tone(180, 0.16, 'square', 0.07, 90); },
  crit() { this.tone(880, 0.2, 'square', 0.08, 220); },
  miss() { this.tone(520, 0.14, 'sine', 0.05, 260); },
  heal() { this.tone(523, 0.25, 'triangle', 0.06, 784); },
  ability() { this.tone(440, 0.22, 'triangle', 0.07, 880); },
  tide() { this.tone(196, 0.5, 'sine', 0.09, 147); },
  victory() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.3, 'triangle', 0.08), i * 130)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => setTimeout(() => this.tone(f, 0.34, 'triangle', 0.08), i * 150)); },
};
