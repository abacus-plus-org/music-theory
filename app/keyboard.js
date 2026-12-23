// On-screen piano keys. Reports presses the same way a MIDI keyboard does.
import { el } from "./dom.js";
import { parseNote, isBlack, midiName, letterOf } from "../theory/notes.js";

export function createKeyboard({ low, high, onDown, onUp }) {
  const lo = parseNote(low).midi, hi = parseNote(high).midi;
  const whites = [];
  for (let n = lo; n <= hi; n++) if (!isBlack(n)) whites.push(n);
  const w = 100 / whites.length;
  const keys = new Map();
  const root = el("div", { class: "keys", role: "group", "aria-label": "On-screen piano" });
  const held = new Map(); // pointer id -> note

  for (let n = lo; n <= hi; n++) {
    const black = isBlack(n);
    const i = whites.filter((x) => x < n).length;
    const key = el("button", {
      type: "button", tabindex: "-1", class: black ? "key black" : "key white", "data-midi": n, "aria-label": midiName(n),
      style: black ? `left:${i * w - w * 0.3}%;width:${w * 0.6}%` : `left:${i * w}%;width:${w}%`,
    }, el("span", { class: "key-label" }));
    keys.set(n, key);
    root.append(key);
  }

  root.addEventListener("pointerdown", (e) => {
    const key = e.target.closest(".key");
    if (!key || e.button > 0) return;
    e.preventDefault();
    const n = Number(key.dataset.midi);
    held.set(e.pointerId, n);
    onDown(n);
  });
  const up = (e) => {
    if (!held.has(e.pointerId)) return;
    const n = held.get(e.pointerId);
    held.delete(e.pointerId);
    onUp(n);
  };
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
  // Screen readers activate a button with a click that has no pointer press.
  root.addEventListener("click", (e) => {
    const key = e.target.closest(".key");
    if (key && e.detail === 0) { const n = Number(key.dataset.midi); onDown(n); setTimeout(() => onUp(n), 200); }
  });

  const label = (n, text) => { const k = keys.get(n); if (k) k.firstChild.textContent = text; };
  return {
    root,
    press(n, on) { const k = keys.get(n); if (k) k.classList.toggle("down", on); },
    // Show where a note is; pass null to clear.
    hint(name) {
      for (const [n, k] of keys) { k.classList.remove("hint"); label(n, ""); }
      if (!name) return;
      const n = parseNote(name).midi;
      if (keys.has(n)) { keys.get(n).classList.add("hint"); label(n, letterOf(name)); }
    },
    destroy() {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    },
  };
}
