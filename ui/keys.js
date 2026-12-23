// On-screen piano. Also shows what a real keyboard is playing.
import { el } from "./dom.js";
import { isBlack, midiName, say } from "../theory/music.js";

export class Keys {
  // onDown(note), onUp(note)
  constructor({ onDown, onUp }) {
    Object.assign(this, { onDown, onUp, latch: false, latched: new Set(), pointers: new Map(), marks: new Map(), low: 60, whites: 15 });
    this.root = el("div", { class: "keys", role: "group", "aria-label": "Piano keys" });
    this.root.addEventListener("pointerdown", (e) => {
      const key = e.target.closest(".key");
      if (!key || e.button > 0) return;
      e.preventDefault();
      this.tap(Number(key.dataset.midi), e.pointerId);
    });
    this.root.addEventListener("click", (e) => { // screen readers click without a pointer
      const key = e.target.closest(".key");
      if (key && e.detail === 0) { const n = Number(key.dataset.midi); this.tap(n, "a11y"); this.lift("a11y"); }
    });
    this.lift = (id) => {
      if (!this.pointers.has(id)) return;
      const n = this.pointers.get(id);
      this.pointers.delete(id);
      if (!this.latched.has(n)) this.onUp(n);
    };
    this.windowUp = (e) => this.lift(e.pointerId);
    this.draw();
  }
  connect() { addEventListener("pointerup", this.windowUp); addEventListener("pointercancel", this.windowUp); }
  disconnect() { removeEventListener("pointerup", this.windowUp); removeEventListener("pointercancel", this.windowUp); }

  // With `latch` on, a tap holds the key down until it's tapped again, so a chord needs one finger.
  tap(n, id) {
    if (this.latched.has(n)) { this.unlatch(n); return; }
    if (this.latch) this.latched.add(n);
    this.pointers.set(id, n);
    this.onDown(n);
  }
  unlatch(n) { if (this.latched.delete(n)) this.onUp(n); }
  unlatchAll() { for (const n of [...this.latched]) this.unlatch(n); }

  get high() { let n = this.low, w = 1; while (w < this.whites) if (!isBlack(++n)) w++; return n; }
  resize(whites) { if (whites !== this.whites) { this.whites = whites; this.draw(); } }
  // Move by octaves until `n` is on screen.
  reveal(n) {
    let low = this.low;
    while (n < low) low -= 12;
    while (n > low + (this.high - this.low)) low += 12;
    if (low !== this.low) { this.low = low; this.draw(); }
  }

  draw() {
    const list = [];
    for (let n = this.low; n <= this.high; n++) list.push(n);
    const w = 100 / this.whites;
    let i = 0;
    this.nodes = new Map();
    this.root.replaceChildren(...list.map((n) => {
      const black = isBlack(n);
      const left = black ? i * w - w * 0.3 : i++ * w;
      const node = el("button", { type: "button", tabindex: "-1", class: "key " + (black ? "black" : "white"), "data-midi": n, "aria-label": midiName(n), style: `left:${left}%;width:${black ? w * 0.6 : w}%` },
        el("span", {}, n % 12 === 0 ? midiName(n) : ""));
      this.nodes.set(n, node);
      return node;
    }));
    for (const [n, kind] of this.marks) this.paint(n, kind);
  }
  paint(n, kind) { const k = this.nodes.get(n); if (k) { k.classList.remove("down", "good", "bad"); if (kind) k.classList.add(kind); } }
  mark(n, kind) { if (kind) this.marks.set(n, kind); else this.marks.delete(n); this.paint(n, kind); }

  hint(notes) {
    for (const k of this.nodes.values()) { k.classList.remove("hint"); const n = Number(k.dataset.midi); k.firstChild.textContent = n % 12 === 0 ? midiName(n) : ""; }
    if (!notes) return;
    let shift = 0;
    const midis = notes.map((x) => x.midi);
    while (Math.min(...midis) + shift < this.low) shift += 12;
    while (Math.max(...midis) + shift > this.high && Math.min(...midis) + shift - 12 >= this.low) shift -= 12;
    for (const x of notes) {
      let n = x.midi + shift;
      if (n > this.high) n -= 12;
      const k = this.nodes.get(n);
      if (k) { k.classList.add("hint"); k.firstChild.textContent = say(x.name); }
    }
  }
}
