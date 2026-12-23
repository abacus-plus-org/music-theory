// A small built-in piano-like sound, for keyboards with no speaker of their own.
export class Sound {
  constructor() { this.ctx = null; this.voices = new Map(); this.stop = () => {}; }

  // Browsers only allow sound after a tap or key press on the page; MIDI doesn't count.
  async unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: "interactive" });
      this.out = this.ctx.createDynamicsCompressor();
      this.out.connect(this.ctx.destination);
    }
    if (this.ctx.state !== "running") await this.ctx.resume();
  }
  get ready() { return !!this.ctx && this.ctx.state === "running"; }

  voice(midi, velocity) {
    const at = this.ctx.currentTime, f = 440 * 2 ** ((midi - 69) / 12);
    const gain = this.ctx.createGain();
    const ring = 2.6 * 2 ** ((60 - midi) / 24);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.05 + 0.22 * (velocity / 127) ** 1.5, at + 0.004);
    gain.gain.setTargetAtTime(0, at + 0.004, ring / 3);
    const oscs = [[1, 1], [2, 0.42], [3, 0.18], [4, 0.09], [5, 0.04]].map(([mult, level]) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.frequency.value = f * mult * (1 + 0.0002 * mult * mult);
      g.gain.setValueAtTime(level, at);
      g.gain.setTargetAtTime(level * 0.2, at, ring / mult);
      o.connect(g).connect(gain);
      o.start(at);
      o.stop(at + ring * 2);
      return o;
    });
    gain.connect(this.out);
    return { gain, oscs };
  }
  fade(v) {
    const t = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setTargetAtTime(0, t, 0.06);
    v.oscs.forEach((o) => { try { o.stop(t + 0.5); } catch { /* already stopped */ } });
  }
  on(midi, velocity = 80) { if (this.ready) { this.off(midi); this.voices.set(midi, this.voice(midi, velocity)); } }
  off(midi) { const v = this.voices.get(midi); if (v) { this.voices.delete(midi); this.fade(v); } }

  // phrase: [{ midis, beats }], at 100 beats a minute. Resolves when it ends or is stopped.
  play(phrase) {
    this.stop();
    return new Promise((resolve) => {
      const timers = [], sounding = new Set();
      let t = 60;
      const end = () => { timers.forEach(clearTimeout); sounding.forEach((v) => this.fade(v)); sounding.clear(); this.stop = () => {}; resolve(); };
      this.stop = end;
      for (const { midis, beats } of phrase) {
        const ms = beats * 600;
        timers.push(setTimeout(() => {
          const vs = midis.map((m) => this.voice(m, 78));
          vs.forEach((v) => sounding.add(v));
          timers.push(setTimeout(() => vs.forEach((v) => { this.fade(v); sounding.delete(v); }), ms * 0.93));
        }, t));
        t += ms;
      }
      timers.push(setTimeout(end, t));
    });
  }
}
let shared = null;
export function sharedSound() {
  if (!shared) {
    shared = new Sound();
    for (const type of ["pointerdown", "keydown"]) addEventListener(type, () => shared.unlock().catch(() => {}), { capture: true });
  }
  return shared;
}
