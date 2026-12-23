// Draws a treble staff as SVG. One staff space is 10 units.
import { svg } from "./dom.js";
import { GLYPHS } from "./glyphs.js";
import { parseNote, letterOf } from "../theory/notes.js";

const S = 10;
const TOP_POS = parseNote("F5").position;    // top line
const BOTTOM_POS = parseNote("E4").position; // bottom line
const MIDDLE_POS = parseNote("B4").position;
const TOP_Y = 40;
const LABEL_Y = 121;
const yOf = (position) => TOP_Y + ((TOP_POS - position) * S) / 2;

function glyph(name, x, y, cls = "") {
  const k = S / 250;
  return svg("path", { d: GLYPHS[name].d, transform: `translate(${x} ${y}) scale(${k} ${-k})`, class: "ink " + cls });
}
const glyphWidth = (name) => (GLYPHS[name].w * S) / 250;
const line = (x1, y1, x2, y2, w, cls = "") => svg("line", { x1, y1, x2, y2, "stroke-width": w, class: "rule " + cls });

function drawNote(x, note) {
  const { name, beats = 1, state = "", label = false } = note;
  const p = parseNote(name).position;
  const y = yOf(p);
  const g = svg("g", { class: "note " + state, "data-note": name });
  const head = beats >= 4 ? "headWhole" : beats >= 2 ? "headHalf" : "headBlack";
  const w = glyphWidth(head);
  for (let q = BOTTOM_POS - 2; q >= p; q -= 2) g.append(line(x - 4, yOf(q), x + w + 4, yOf(q), 1.5));
  for (let q = TOP_POS + 2; q <= p; q += 2) g.append(line(x - 4, yOf(q), x + w + 4, yOf(q), 1.5));
  g.append(glyph(head, x, y));
  if (beats < 4) {
    const up = p < MIDDLE_POS;
    const sx = up ? x + w - 0.6 : x + 0.6;
    const ey = up ? y - 35 : y + 35;
    g.append(line(sx, y + (up ? -1.7 : 1.7), sx, ey, 1.2, "stem"));
    if (beats < 1) g.append(glyph(up ? "flagUp" : "flagDown", sx - 0.6, ey));
  }
  if ([3, 1.5].includes(beats)) {
    const onLine = (p - BOTTOM_POS) % 2 === 0;
    g.append(svg("circle", { cx: x + w + 5, cy: onLine ? y - S / 2 : y, r: 2, class: "ink" }));
  }
  if (label) {
    const t = svg("text", { x: x + w / 2, y: LABEL_Y, class: "note-label", "text-anchor": "middle" });
    t.textContent = letterOf(name);
    g.append(t);
  }
  return g;
}

// top and bottom crop the drawing; `end` is where the staff lines stop.
function frame(width, label, { top = 14, bottom = 106, end = width - 4 } = {}) {
  const root = svg("svg", { viewBox: `0 ${top} ${width} ${bottom - top}`, class: "staff", role: "img", "aria-label": label });
  for (let i = 0; i < 5; i++) root.append(line(4, TOP_Y + i * S, end, TOP_Y + i * S, 1.1));
  root.append(glyph("gClef", 10, yOf(parseNote("G4").position)));
  return root;
}

// Played notes far off the staff would fall outside the picture, so they get words only.
export const canShow = (name) => { const p = parseNote(name).position; return p >= BOTTOM_POS - 4 && p <= TOP_POS + 3; };

// A row of notes. `ghost` draws a played wrong note beside the last one.
export function staffRow(notes, { label = "Treble staff", ghost = null, gap = 34, minWidth = 150 } = {}) {
  const start = 54;
  const width = Math.max(minWidth, start + notes.length * gap + (ghost ? 26 : 0) + 8);
  const root = frame(width, label, { bottom: notes.some((n) => n.label) ? 126 : 106 });
  const spare = (width - start - notes.length * gap - (ghost ? 26 : 0)) / 2;
  notes.forEach((n, i) => root.append(drawNote(start + spare + i * gap, n)));
  if (ghost) root.append(drawNote(start + spare + notes.length * gap - 6, { name: ghost, state: "ghost" }));
  return root;
}

// A melody in 4/4, `perLine` bars to a line. states[i] styles the i-th note.
export function staffMelody(bars, { perLine = 4, states = [], label = "Melody" } = {}) {
  const box = document.createElement("div");
  box.className = "melody";
  let n = 0;
  for (let b = 0; b < bars.length; b += perLine) {
    const first = b === 0;
    const start = first ? 62 : 44;
    const barWidth = 130;
    const width = start + perLine * barWidth + 6;
    const row = bars.slice(b, b + perLine);
    const root = frame(width, `${label}, bars ${b + 1} to ${b + row.length}`,
      { top: 18, bottom: 102, end: start + row.length * barWidth + (b + row.length === bars.length ? 5 : 0) });
    if (first) root.append(glyph("time4", 42, yOf(MIDDLE_POS) - S), glyph("time4", 42, yOf(MIDDLE_POS) + S));
    row.forEach((bar, i) => {
      const x0 = start + i * barWidth + 10;
      // Longer notes get more room, but short ones never get squeezed together.
      const total = bar.reduce((sum, note) => sum + Math.sqrt(note.beats), 0);
      let used = 0;
      for (const note of bar) {
        root.append(drawNote(x0 + (used / total) * (barWidth - 20), { ...note, state: states[n] || "" }));
        used += Math.sqrt(note.beats);
        n++;
      }
      const x = start + (i + 1) * barWidth;
      const end = b + i === bars.length - 1;
      root.append(line(x, TOP_Y, x, TOP_Y + 4 * S, 1.3));
      if (end) root.append(line(x + 4, TOP_Y, x + 4, TOP_Y + 4 * S, 3.5));
    });
    box.append(root);
  }
  return box;
}
