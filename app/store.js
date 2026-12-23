// Progress and settings, kept in this browser only.
const KEY = "music-theory.v1";
const fresh = () => ({ steps: {}, notes: {}, review: {}, log: [], settings: { sound: true, anyOctave: false } });

export class Store {
  constructor() {
    this.data = fresh();
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (saved) this.data = { ...this.data, ...saved, settings: { ...this.data.settings, ...saved.settings } };
    } catch { /* private window or damaged data: start clean */ }
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* still works, just isn't kept */ } }
  step(id) { return this.data.steps[id] || {}; }
  setStep(id, change) { this.data.steps[id] = { ...this.step(id), ...change }; this.save(); }
  // One line per finished activity, for playtest reports.
  log(entry) { this.data.log = [...this.data.log, { at: new Date().toISOString(), ...entry }].slice(-300); this.save(); }
  resetProgress() { this.data = { ...fresh(), settings: this.data.settings }; this.save(); }
}
