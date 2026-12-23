// A small built-in piano-like sound, for keyboards with no speaker of their own.
export class Sound {
  constructor() { this.ctx = null; this.voices = new Map(); this.enabled = true; }

  // Browsers only allow sound after a tap or key press on the page; MIDI doesn't count.
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx({ latencyHint: "interactive" });
      this.out = this.ctx.createDynamicsCompressor();
      this.out.connect(this.ctx.destination);
    }
    if (this.ctx.state !== "running") this.ctx.resume().catch(() => {});
  }

  get ready() { return !!this.ctx && this.ctx.state === "running"; }

  voice(midi, velocity, at) {
    const f = 440 * 2 ** ((midi - 69) / 12);
    const gain = this.ctx.createGain();
    const peak = 0.05 + 0.25 * (velocity / 127) ** 1.5;
    const ring = 2.6 * 2 ** ((60 - midi) / 24);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + 0.004);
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

  on(midi, velocity = 80) {
    if (!this.enabled || !this.ready) return;
    this.off(midi);
    this.voices.set(midi, this.voice(midi, velocity, this.ctx.currentTime));
  }

  off(midi) {
    const v = this.voices.get(midi);
    if (!v) return;
    this.voices.delete(midi);
    this.fade(v);
  }

  fade(v) {
    const t = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setTargetAtTime(0, t, 0.06);
    v.oscs.forEach((o) => { try { o.stop(t + 0.5); } catch { /* already stopped */ } });
  }

  // notes: [{midi, beats}]. Returns a function that stops playback.
  play(notes, tempo, onNote, onEnd) {
    this.unlock();
    const timers = [];
    let current = null, t = 100;
    const beat = 60000 / tempo;
    notes.forEach((n, i) => {
      timers.push(setTimeout(() => {
        onNote(i);
        if (this.ctx && this.ready) current = this.voice(n.midi, 80, this.ctx.currentTime);
      }, t));
      timers.push(setTimeout(() => { if (current) this.fade(current); current = null; }, t + n.beats * beat * 0.92));
      t += n.beats * beat;
    });
    timers.push(setTimeout(onEnd, t));
    return () => { timers.forEach(clearTimeout); if (current) this.fade(current); };
  }
}
