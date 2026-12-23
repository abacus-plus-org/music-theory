// Draws a staff: clef, key signature, and columns of whole notes. One staff space is 10 units.
//
// drawStaff({ clef, key, columns, slots, range, label })
//   columns: [[{ name, state }]]  state is a CSS class; a column "|" is a divider
//   slots:   room to keep for this many columns, so nothing shifts as notes appear
//   range:   note names that must fit, so the height stays put too
import { svg } from "./dom.js";
import { GLYPHS } from "./glyphs.js";
import { parse, keyAccidentals } from "../theory/music.js";

const S = 10, TOP = 40, K = S / 250;
const TOP_LINE = { treble: parse("F5").position, bass: parse("A3").position };
const KEY_NOTES = { "#": ["F5", "C5", "G5", "D5", "A4", "E5", "B4"], b: ["B4", "E5", "A4", "D5", "G4", "C5", "F4"] };

const glyph = (id, x, y) => svg("path", { d: GLYPHS[id].d, transform: `translate(${x} ${y}) scale(${K} ${-K})`, class: "ink" });
const width = (id) => GLYPHS[id].w * K;
const rule = (x1, y1, x2, y2, w = 1.1) => svg("line", { x1, y1, x2, y2, "stroke-width": w, class: "rule" });

export function drawStaff({ clef = "treble", key = 0, columns = [], slots = columns.length, range = [], label = "Staff" }) {
  const top = TOP_LINE[clef], bottom = top - 8;
  const y = (position) => TOP + ((top - position) * S) / 2;
  const head = width("whole");
  const long = slots > 4;
  const gap = long ? 33 : 50;
  const signature = keyAccidentals(key);
  const start = 48 + signature.length * 10 + (signature.length ? 8 : 0);
  const w = Math.max(170, start + 16 + slots * gap);
  const heights = [...range, ...columns.flat().filter((n) => n.name).map((n) => n.name)].map((n) => y(parse(n).position));
  const yMin = Math.min(16, ...heights.map((h) => h - 14)), yMax = Math.max(106, ...heights.map((h) => h + 14));

  const root = svg("svg", { viewBox: `0 ${yMin} ${w} ${yMax - yMin}`, class: "staff", role: "img", "aria-label": label });
  root.style.setProperty("--ratio", w / (yMax - yMin));
  for (let i = 0; i < 5; i++) root.append(rule(2, TOP + i * S, w - 2, TOP + i * S));
  root.append(clef === "treble" ? glyph("treble", 8, TOP + 3 * S) : glyph("bass", 8, TOP + S));
  const kind = key > 0 ? "#" : "b";
  const shift = clef === "bass" ? 14 : 0;
  signature.forEach((_, i) => root.append(glyph(kind, 42 + i * 10, y(parse(KEY_NOTES[kind][i]).position - shift))));

  const spare = (w - start - slots * gap) / 2;
  columns.forEach((column, i) => {
    const x = start + spare + i * gap + (gap - head) / 2 + 5;
    if (column === "|") { root.append(rule(x + head / 2 - 4, TOP, x + head / 2 - 4, TOP + 4 * S, 1.6)); return; }
    drawColumn(root, column, x, { y, top, bottom, head, signature });
  });
  return root;
}

function drawColumn(root, column, x, { y, top, bottom, head, signature }) {
  const notes = column.map((n) => ({ ...n, ...parse(n.name) })).sort((a, b) => a.position - b.position);
  // Notes a step apart can't share a column: the upper one moves right.
  notes.forEach((n, i) => { n.dx = i && n.position - notes[i - 1].position <= 1 && !notes[i - 1].dx ? head - 1 : 0; });
  // Accidentals stack leftwards when they'd overlap.
  const lanes = [], widths = [];
  for (const n of [...notes].reverse()) {
    const inKey = signature.find((k) => k[0] === n.letter);
    const sign = inKey ? (inKey.slice(1) === n.acc ? "" : n.acc || "n") : n.acc;
    if (!sign) continue;
    let lane = lanes.findIndex((p) => p - n.position >= 6);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = n.position;
    n.sign = sign;
    n.lane = lane;
    widths[lane] = Math.max(widths[lane] || 0, width(sign) + 2);
  }
  x += Math.max(0, widths.reduce((a, b) => a + b, 0) - 20); // keep a crowd of accidentals off the clef
  for (const n of notes) {
    const g = svg("g", { class: "note " + (n.state || ""), "data-note": n.name });
    const nx = x + n.dx, ny = y(n.position);
    for (let p = bottom - 2; p >= n.position; p -= 2) g.append(rule(nx - 4, y(p), nx + head + 4, y(p), 1.5));
    for (let p = top + 2; p <= n.position; p += 2) g.append(rule(nx - 4, y(p), nx + head + 4, y(p), 1.5));
    g.append(glyph("whole", nx, ny));
    if (n.sign) g.append(glyph(n.sign, x - 3 - width(n.sign) - widths.slice(0, n.lane).reduce((a, b) => a + b, 0), ny));
    root.append(g);
  }
}
