// Decides whether what's being played is the answer. Octave doesn't matter unless asked to;
// shape does: what's lowest in a chord, which way an interval goes.
//
// createJudge({ mode: "sequence" | "interval" | "chord", notes: ["C4", ...] })
// down/up return { status: "progress" | "right" | "wrong" | "hint", matched: [indexes], hint? }
import { midiOf, say } from "./music.js";

const pitchClass = (n) => ((n % 12) + 12) % 12, exactly = (n) => n;
const range = (n) => Array.from({ length: n }, (_, i) => i);

export function createJudge({ mode, notes }, { octave = "any" } = {}) {
  const want = notes.map(midiOf);
  return { sequence, interval, chord }[mode](notes, want, octave === "exact" ? exactly : pitchClass);
}

function sequence(notes, want, mod) {
  let at = 0;
  return {
    down(n) {
      if (mod(n) !== mod(want[at])) return { status: "wrong", matched: range(at) };
      at++;
      return { status: at === want.length ? "right" : "progress", matched: range(at) };
    },
    up: () => ({ status: "progress", matched: range(at) }),
  };
}

// Two notes, together or one after the other, in either order.
function interval(notes, want, mod) {
  const gap = want[1] - want[0];
  let first = null;
  return {
    down(n) {
      if (first === null) {
        const i = want.findIndex((w) => mod(w) === mod(n));
        if (i < 0) return { status: "wrong", matched: [] };
        first = { n, i };
        return { status: "progress", matched: [i] };
      }
      if (n === first.n) return { status: "progress", matched: [first.i] };
      const played = n - first.n;
      // An octave's two notes share a name, so the first could have been either one.
      if (played === (first.i ? -gap : gap) || (gap % 12 === 0 && Math.abs(played) === Math.abs(gap))) return { status: "right", matched: [0, 1] };
      if (mod(n) === mod(want[1 - first.i])) {
        const where = gap % 12 === 0 ? "exactly one octave apart" : `with ${say(notes[1])} just ${gap > 0 ? "above" : "below"} ${say(notes[0])}`;
        return { status: "hint", matched: [first.i], hint: `Right notes. Play them ${where}.` };
      }
      return { status: "wrong", matched: [first.i] };
    },
    up: () => ({ status: "progress", matched: first ? [first.i] : [] }),
  };
}

// All held at once.
function chord(notes, want, mod) {
  const held = new Set();
  const check = () => {
    const pcs = new Set([...held].map(mod));
    const matched = range(want.length).filter((i) => pcs.has(mod(want[i])));
    if ([...pcs].some((p) => !want.some((w) => mod(w) === p))) return { status: "wrong", matched };
    if (matched.length < want.length) return { status: "progress", matched };
    if (mod(Math.min(...held)) !== mod(want[0])) return { status: "hint", matched, hint: `Right notes. Now put ${say(notes[0])} at the bottom.` };
    return { status: "right", matched };
  };
  return {
    down(n) { held.add(n); return check(); },
    up(n) { held.delete(n); return { status: "progress", matched: check().matched }; },
  };
}
