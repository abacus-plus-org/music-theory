// Answers a musictheory.net exercise from a MIDI note by pressing the page's own controls.
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const WHITE = [0, 2, 4, 5, 7, 9, 11];
const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

function press(el, x, y) {
  const down = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1, isPrimary: true, pointerType: "mouse", view: window };
  const up = { ...down, buttons: 0 };
  el.dispatchEvent(new PointerEvent("pointerdown", down));
  el.dispatchEvent(new MouseEvent("mousedown", down));
  el.dispatchEvent(new PointerEvent("pointerup", up));
  el.dispatchEvent(new MouseEvent("mouseup", up));
  el.dispatchEvent(new MouseEvent("click", up));
}

const canvasPixels = (c) => { try { return c.getContext("2d").getImageData(0, 0, c.width, c.height); } catch { return null; } };

// The on-screen piano: one wide, unlabeled button exactly covering a canvas.
function findPiano() {
  for (const el of document.querySelectorAll('[role="button"]')) {
    if (el.textContent.trim() || el.getAttribute("aria-label")) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 200 || r.height < 60) continue;
    const canvases = [...document.querySelectorAll("canvas")].filter((c) => {
      const q = c.getBoundingClientRect();
      return Math.abs(q.x - r.x) < 3 && Math.abs(q.y - r.y) < 3 && Math.abs(q.width - r.width) < 3 && Math.abs(q.height - r.height) < 3;
    });
    if (canvases.length) return { el, r, whites: countWhites(canvases) };
  }
  return null;
}

// Count the lines between white keys near the bottom edge. Starts on C, whole octaves plus one.
function countWhites(canvases) {
  for (const c of canvases) {
    const p = canvasPixels(c);
    if (!p) continue;
    const y = Math.floor(c.height * 0.88);
    let lines = 0, inLine = false;
    for (let x = Math.floor(c.width * 0.01); x < c.width * 0.99; x++) {
      const i = (y * c.width + x) * 4;
      const line = p.data[i + 3] > 60 && p.data[i] < 215 && p.data[i + 1] < 215;
      if (line && !inLine) lines++;
      inLine = line;
    }
    if (lines >= 7 && lines % 7 === 0) return lines + 1;
  }
  return 15;
}

function noteButtons() {
  const out = [];
  for (const el of document.querySelectorAll('[role="button"]')) {
    const m = /^([A-G])\s*([#♯b♭]?)$/.exec(el.textContent.trim());
    if (!m || !visible(el)) continue;
    const acc = m[2] === "" ? "natural" : "#♯".includes(m[2]) ? "sharp" : "flat";
    out.push({ el, acc, pc: (NAMES[m[1]] + (acc === "sharp" ? 1 : acc === "flat" ? 11 : 0)) % 12 });
  }
  return out.length >= 7 ? out : [];
}

// One piano key can be B or C-flat. The player sees which on the staff, so look too:
// count tall upright strokes right of the clef. A flat has one, a sharp two, none is natural.
export function shownAccidental(image) {
  const { data, width: w, height: h } = image;
  const x0 = Math.floor(w * 0.2);
  const dark = (x, y) => { const i = (y * w + x) * 4; return data[i + 3] > 110 && data[i] < 110 && data[i + 1] < 125 && data[i + 2] < 110; };
  const rows = [];
  for (let y = 0; y < h; y++) {
    let n = 0;
    for (let x = x0; x < w; x += 4) if (dark(x, y)) n++;
    if (n > ((w - x0) / 4) * 0.8 && (!rows.length || y - rows[rows.length - 1] > 3)) rows.push(y);
  }
  if (rows.length < 5) return null;
  const space = rows[1] - rows[0];
  let strokes = 0, inStroke = false;
  for (let x = x0; x < w; x++) {
    let run = 0, best = 0;
    for (let y = 0; y < h; y++) { run = dark(x, y) ? run + 1 : 0; if (run > best) best = run; }
    const tall = best > space * 1.6;
    if (tall && !inStroke) strokes++;
    inStroke = tall;
  }
  return ["natural", "flat", "sharp"][strokes] || null;
}

function accidentalOnPage() {
  const c = [...document.querySelectorAll("canvas")].filter(visible).sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const image = c && canvasPixels(c);
  return image ? shownAccidental(image) : null;
}

export const supported = () => (findPiano() ? "piano" : noteButtons().length ? "names" : null);

// prefer: "sharp" or "flat", for black keys when the page doesn't show which.
export function answer(midi, prefer = "sharp") {
  const piano = findPiano();
  if (piano) {
    const top = 60 + ((piano.whites - 1) / 7) * 12;
    let n = midi;
    while (n < 60) n += 12;
    while (n > top) n -= 12;
    const pc = n % 12, octave = Math.floor((n - 60) / 12), white = WHITE.indexOf(pc), w = piano.r.width / piano.whites;
    const col = octave * 7 + (white >= 0 ? white + 0.5 : WHITE.indexOf(pc - 1) + 1);
    press(piano.el, piano.r.x + col * w, piano.r.y + piano.r.height * (white >= 0 ? 0.85 : 0.35));
    return true;
  }
  const fits = noteButtons().filter((b) => b.pc === midi % 12);
  if (!fits.length) return false;
  const by = (acc) => fits.find((b) => b.acc === acc);
  const shown = fits.length > 1 && /\/exercises\/note(\/|$)/.test(location.pathname) ? accidentalOnPage() : null;
  const { el } = by(shown) || by("natural") || by(prefer) || fits[0];
  const r = el.getBoundingClientRect();
  press(el, r.x + r.width / 2, r.y + r.height / 2);
  return true;
}
