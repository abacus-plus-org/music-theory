// <music-exercise exercise="build-chord"></music-exercise>
//
// Attributes
//   exercise   an id from exercises/index.js
//   level      optional: stay on this level (1 is easiest) instead of adapting
//   goal       optional: finish after this many questions
// Events (they bubble)
//   answer     { exercise, item, level, firstTry, ms }
//   complete   { exercise, asked, right, medianMs }   when `goal` is reached
// Property
//   store      { get(id), set(id, progress) }   defaults to this browser's storage
import { el } from "./dom.js";
import { drawStaff } from "./staff.js";
import { Keys } from "./keys.js";
import { sharedSound } from "./sound.js";
import { connectionText } from "./connection.js";
import { sharedMidi } from "../input/shared.js";
import { createJudge } from "../theory/judge.js";
import { emptyProgress, picker, update, median } from "../theory/adapt.js";
import { parse, midiOf, midiName, spell, say } from "../theory/music.js";
import { options, changes } from "./options.js";
import { byId } from "../exercises/index.js";

const TAP_TIP = "Tap each key. It stays down until you tap it again.";
const STUCK_MS = 8000;
const KEY = "music-exercise.";
export const localStore = {
  get(id) { try { return JSON.parse(localStorage.getItem(KEY + id)); } catch { return null; } },
  set(id, progress) { try { localStorage.setItem(KEY + id, JSON.stringify(progress)); } catch { /* still works, just isn't kept */ } },
};

export class MusicExercise extends HTMLElement {
  static observedAttributes = ["exercise", "level", "goal"];

  constructor() {
    super();
    this.store = localStore;
    this.midi = sharedMidi();
    this.sound = sharedSound();
    this.keys = new Keys({ onDown: (n) => this.down(n, 80), onUp: (n) => this.up(n) });
    this.timers = new Set();
    this.held = new Set();

    this.chip = el("button", { type: "button", class: "chip", onclick: () => this.midi.connect() });
    this.tally = el("span", { class: "tally" });
    this.ask = el("h2", { "aria-live": "polite" });
    this.paper = el("div", { class: "paper" });
    this.message = el("p", { class: "message", role: "status" });
    this.hearButton = el("button", { type: "button", onclick: () => this.hear() }, "Hear it again");
    this.showButton = el("button", { type: "button", onclick: () => this.showMe() }, "Show me");
    this.again = el("button", { type: "button", class: "main", hidden: true, onclick: () => this.restart() }, "Go again");
    this.root = el("div", { class: "player" },
      el("div", { class: "bar" }, this.tally, this.chip),
      el("div", { class: "stage" }, this.ask, this.paper, this.message,
        el("div", { class: "buttons" }, this.hearButton, this.showButton, this.again)),
      this.keys.root);
    this.attachShadow({ mode: "open" }).append(el("link", { rel: "stylesheet", href: new URL("exercise-element.css", import.meta.url).href }), this.root);

    this.onDown = (e) => this.down(e.detail.note, e.detail.velocity, true);
    this.onUp = (e) => this.up(e.detail.note);
    this.onConnection = () => this.drawConnection();
    this.onOptions = () => this.applyOptions();
    this.sizer = new ResizeObserver(([entry]) => this.keys.resize(entry.contentRect.width < 560 ? 12 : 15));
  }

  connectedCallback() {
    this.midi.addEventListener("noteon", this.onDown);
    this.midi.addEventListener("noteoff", this.onUp);
    this.midi.addEventListener("connection", this.onConnection);
    changes.addEventListener("change", this.onOptions);
    this.keys.connect();
    this.sizer.observe(this);
    this.drawConnection();
    this.restart();
    this.applyOptions();
  }
  disconnectedCallback() {
    this.midi.removeEventListener("noteon", this.onDown);
    this.midi.removeEventListener("noteoff", this.onUp);
    this.midi.removeEventListener("connection", this.onConnection);
    changes.removeEventListener("change", this.onOptions);
    this.keys.disconnect();
    this.sizer.disconnect();
    this.clearTimers();
    this.sound.stop();
    for (const n of this.held) this.sound.off(n);
    this.held.clear();
  }
  attributeChangedCallback() { if (this.isConnected) this.restart(); }

  after(ms, fn) { const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms); this.timers.add(t); }
  clearTimers() { this.timers.forEach(clearTimeout); this.timers.clear(); }

  // Takes effect at once, without disturbing the question on screen.
  applyOptions() {
    this.root.dataset.keys = options.keys;
    this.root.style.setProperty("--staff-size", options.staffSize);
    this.root.style.setProperty("--text-size", options.textSize);
    if (!this.q) return;
    this.offerHelp();
    if (this.done) this.say(options.answer ? this.q.answer : "", "good");
    this.draw();
  }
  offerHelp() {
    const { help } = options, missed = this.misses > 0;
    this.showButton.hidden = this.done || this.helped || !(help === "always" || (help !== "never" && missed) || (help === "stuck" && this.stuck));
  }

  /* ---------- level and score ---------- */
  restart() {
    this.exercise = byId(this.getAttribute("exercise"));
    if (!this.exercise) { this.ask.textContent = `There's no exercise called "${this.getAttribute("exercise")}".`; return; }
    this.progress = { ...emptyProgress(), ...this.store.get(this.exercise.id) };
    this.progress.level = Math.min(this.progress.level, this.exercise.levels.length - 1);
    const pinned = Number(this.getAttribute("level"));
    this.progress.auto = !pinned;
    if (pinned) { this.progress.level = Math.min(pinned, this.exercise.levels.length) - 1; }
    this.session = { asked: 0, right: 0, times: [] };
    this.last = null;
    this.note = "";
    this.again.hidden = true;
    this.next();
  }
  chooseLevel(value) {
    this.progress.auto = value === "auto";
    if (!this.progress.auto) this.progress.level = Number(value);
    Object.assign(this.progress, { since: 0, recent: [] });
    this.store.set(this.exercise.id, this.progress);
    this.next();
  }
  drawTally() {
    const goal = Number(this.getAttribute("goal")), { asked } = this.session;
    this.tally.textContent = goal ? `${Math.min(asked + (this.done ? 0 : 1), goal)} of ${goal}` : "";
  }
  drawConnection() {
    const [short, long = ""] = connectionText(this.midi);
    this.chip.textContent = short;
    this.chip.title = long;
    this.chip.className = "chip " + this.midi.status;
    this.root.classList.toggle("has-midi", this.midi.status === "connected");
    if (this.midi.status === "connected" && this.message.textContent === TAP_TIP) this.say("");
    if (["denied", "error", "insecure"].includes(this.midi.status)) this.say(long);
  }
  say(text, kind = "") { this.message.textContent = text; this.message.className = "message " + kind; }

  /* ---------- one question ---------- */
  next() {
    this.clearTimers();
    this.sound.stop();
    this.keys.unlatchAll();
    this.keys.hint(null);
    for (const n of this.held) this.keys.mark(n, "down"); // drop the last question's colors
    const level = this.exercise.levels[this.progress.level];
    const q = (this.q = this.exercise.make(level, { pick: picker(this.progress, this.last), random: Math.random }));
    this.last = q.item;
    this.judge = createJudge(q.expect, options);
    Object.assign(this, { matched: [], stray: null, misses: 0, helped: false, done: false, stuck: false, heard: false, shownAt: performance.now() });
    this.keys.latch = q.expect.mode === "chord";
    this.ask.textContent = q.ask;
    this.hearButton.hidden = !q.hear;
    // Help stays out of the way until it looks wanted.
    this.root.classList.remove("helping");
    this.offerHelp();
    this.after(STUCK_MS, () => { this.stuck = true; this.offerHelp(); });
    this.say(this.note || (this.keys.latch && this.midi.status !== "connected" ? TAP_TIP : ""), this.note ? "good" : "");
    this.note = "";
    this.drawTally();
    this.draw();
    this.emit("question", { item: q.item, level: this.progress.level + 1 });
    if (q.hear) this.hear(true);
  }

  async hear(first = false) {
    const phrase = this.q.hear.map(({ notes, beats }) => ({ midis: notes.map(midiOf), beats })), q = this.q;
    if (first && !this.sound.ready) { this.hearButton.textContent = "Tap to hear it"; this.hearButton.className = "main"; return; }
    await this.sound.unlock();
    if (q !== this.q) return;
    this.hearButton.textContent = "Hear it again";
    this.hearButton.className = "";
    if (!this.heard) { this.heard = true; this.shownAt = performance.now(); }
    await this.sound.play(phrase);
  }

  down(n, velocity, fromMidi = false) {
    if (!this.q || (fromMidi && !this.active())) return;
    this.sound.stop();
    this.held.add(n);
    if (options.sound) this.sound.on(n, velocity);
    this.keys.reveal(n);
    this.keys.mark(n, "down");
    if (this.done) return;
    this.respond(n, this.judge.down(n));
  }
  up(n) {
    this.held.delete(n);
    this.sound.off(n);
    this.keys.mark(n, null);
    if (!this.q || this.done) return;
    const r = this.judge.up(n);
    if (this.q.expect.mode === "chord") { this.matched = r.matched; this.draw(); }
  }
  // With several exercises on a page, the keyboard plays the one last touched, or the first in view.
  active() {
    const all = [...document.querySelectorAll("music-exercise")];
    if (all.length < 2) return true;
    if (all.includes(MusicExercise.current)) return MusicExercise.current === this;
    return all.find((x) => { const r = x.getBoundingClientRect(); return r.bottom > 80 && r.top < innerHeight - 80; }) === this;
  }

  respond(n, r) {
    this.matched = r.matched;
    if (r.status === "wrong") {
      const q = this.q;
      if (q.expect.mode === "chord") this.after(options.slip, () => { if (q === this.q && !this.done && this.held.has(n)) this.miss(n); });
      else this.miss(n);
    } else if (r.status === "right") this.right(n);
    else {
      this.stray = null;
      this.keys.mark(n, "good");
      this.say(r.status === "hint" ? r.hint : "", r.status === "hint" ? "hint" : "");
    }
    this.draw();
  }

  target() { const { mode, notes } = this.q.expect; return mode === "sequence" ? notes[this.matched.length] : notes.find((_, i) => !this.matched.includes(i)) || notes[0]; }

  // Write a wrong note the way it relates to the right one: F when F-sharp was wanted, not E-sharp.
  spellNear(n, name) {
    const t = parse(name);
    let m = n;
    while (m - t.midi > 6) m -= 12;
    while (t.midi - m > 6) m += 12;
    const same = spell(t.position, m);
    return same && parse(same).acc.length <= 1 ? same : midiName(m, t.acc.startsWith("b") || this.q.expect.notes.some((x) => parse(x).acc.startsWith("b")));
  }
  miss(n) {
    this.misses++;
    this.offerHelp();
    const wrote = (this.stray = this.spellNear(n, this.target()));
    this.keys.mark(n, "bad");
    const { mode, notes } = this.q.expect;
    this.say(`That's ${say(wrote)}.${mode === "interval" && !this.matched.length ? ` Start from ${say(notes[0])}.` : ""}`, "bad");
    if (this.keys.latched.has(n)) this.after(350, () => this.keys.unlatch(n));
    this.draw();
  }
  showMe() {
    this.helped = true;
    this.offerHelp();
    this.root.classList.add("helping");
    const { mode, notes } = this.q.expect;
    this.stray = null;
    this.keys.hint((mode === "sequence" && notes.length > 1 ? notes.slice(this.matched.length) : notes).map((name) => ({ name, midi: midiOf(name) })));
    this.say(`${this.q.answer}. Now play it.`, "hint");
    this.draw();
  }

  right(n) {
    const ms = performance.now() - this.shownAt, firstTry = !this.misses && !this.helped, { q } = this;
    this.done = true;
    this.stray = null;
    this.keys.mark(n, "good");
    this.keys.hint(null);
    this.say(options.answer ? q.answer : "", "good");
    this.offerHelp();
    this.session.asked++;
    if (firstTry) { this.session.right++; this.session.times.push(ms); }
    const { progress, change } = update(this.progress, { item: q.item, firstTry, ms }, this.exercise.levels.length, options);
    const level = this.progress.level;
    this.progress = progress;
    this.store.set(this.exercise.id, progress);
    if (change) { this.note = `${change > 0 ? "Moving up" : "Stepping back"}: ${this.exercise.levels[progress.level].label}`; this.last = null; }
    this.drawTally();
    this.emit("answer", { item: q.item, level: level + 1, firstTry, ms: Math.round(ms) });
    const goal = Number(this.getAttribute("goal"));
    const pause = q.expect.notes.length === 1 && this.exercise.group !== "Hear" ? 550 : 1300; // times options.pause
    this.after(pause * options.pause, () => (goal && this.session.asked >= goal ? this.finish() : this.next()));
  }
  finish() {
    const { asked, right, times } = this.session, m = median(times);
    this.keys.unlatchAll();
    this.q = null;
    this.ask.textContent = `${right} of ${asked} on the first try`;
    this.say(m ? `You usually answered in ${(m / 1000).toFixed(1)} seconds.` : "");
    this.paper.replaceChildren();
    this.hearButton.hidden = true;
    this.again.hidden = false;
    this.emit("complete", { asked, right, medianMs: m && Math.round(m) });
  }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { bubbles: true, detail: { exercise: this.exercise.id, ...detail } })); }

  /* ---------- the staff follows what you play ---------- */
  draw() {
    const { staff, expect } = this.q, { mode, notes } = expect;
    const reveal = this.helped || this.done;
    const cell = (name, i) => (this.matched.includes(i) || this.done ? { name, state: "good" } : staff.show ? { name } : reveal ? { name, state: "hint" } : null);
    const cells = notes.map(cell);
    const mine = mode === "chord" ? [cells.filter(Boolean)] : cells.map((c) => (c ? [c] : []));
    const columns = [...(staff.example ? [...staff.example.map((name) => [{ name }]), "|"] : []), ...mine];
    const slots = columns.length + 1; // the last one is for a wrong note
    if (this.stray && options.stray) columns.push([{ name: this.stray, state: "bad" }]);
    const shown = [...(staff.example || []), ...(staff.show ? notes : [])];
    this.paper.replaceChildren(drawStaff({ clef: staff.clef, key: staff.key, columns, slots, range: [...notes, ...(staff.example || [])],
      label: `${staff.clef} staff${staff.key !== undefined ? ` with ${Math.abs(staff.key)} ${staff.key < 0 ? "flats" : "sharps"}` : ""}${shown.length ? " with notes to read" : ""}` }));
  }
}
MusicExercise.current = null;
document.addEventListener("pointerdown", (e) => { const x = e.composedPath().find((n) => n instanceof MusicExercise); if (x) MusicExercise.current = x; }, { capture: true });
customElements.define("music-exercise", MusicExercise);
