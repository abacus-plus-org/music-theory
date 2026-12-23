// Every exercise in the app. To add one, add an entry: no other file needs to change.
//
// levels: easiest first. Each has a `label` and whatever make() needs.
// make(level, { pick, random }) returns a question:
//   item    what's being tested, for tracking weak spots ("P5", "Bb")
//   ask     the instruction
//   answer  shown once it's right
//   expect  what to play: { mode, notes } (see theory/judge.js)
//   staff   { clef, key, show } `show` puts the notes on the staff to be read;
//           without it the staff starts empty and fills in as you play.
//           `example` puts other notes there first.
//   hear    [{ notes, beats }] to play aloud
import { INTERVALS, SCALES, CHORDS, INVERSIONS, above, scale, chord, say, parse, keyTonic, keyAccidentals } from "../theory/music.js";

const NATURALS = ["C", "D", "E", "F", "G", "A", "B"];
const EASY = ["C", "F", "G"];
const COMMON = ["C", "D", "Eb", "E", "F", "G", "Ab", "A", "Bb"];
const ALL = ["C", "C#", "Db", "D", "Eb", "E", "F", "F#", "Gb", "G", "Ab", "A", "Bb", "B"];
const any = (list, random) => list[Math.floor(random() * list.length)];
const span = (low, high) => { const out = []; for (let p = parse(low).position; p <= parse(high).position; p++) out.push(NATURALS[p % 7] + Math.floor(p / 7)); return out; };
const an = (words) => (/^[aeiou]/.test(words) ? "an " : "a ") + words;
// Try roots until the result can be spelled without triple accidentals.
const buildable = (roots, build, random) => { const ok = roots.filter((r) => build(r + "4")); return any(ok, random) + "4"; };
const chordName = (root, type) => `${say(root)} ${CHORDS[type][0]}`;
const oneAfterAnother = (notes, beats = 1) => notes.map((n) => ({ notes: [n], beats }));
const TRIADS = ["maj", "min", "dim", "aug"], SEVENTHS = ["maj7", "dom7", "min7", "hdim7", "dim7"];

export const EXERCISES = [
  /* ---------- Read: it's on the staff, play it ---------- */
  {
    id: "read-note", group: "Read", title: "Notes",
    levels: [
      { label: "Middle C to G", pools: [["treble", span("C4", "G4")]] },
      { label: "Middle C to high C", pools: [["treble", span("C4", "C5")]] },
      { label: "Whole treble staff", pools: [["treble", span("C4", "G5")]] },
      { label: "Bass staff", pools: [["bass", span("F2", "C4")]] },
      { label: "Both clefs", pools: [["treble", span("C4", "G5")], ["bass", span("F2", "C4")]] },
      { label: "Sharps and flats", pools: [["treble", span("C4", "G5")], ["bass", span("F2", "C4")]], accidentals: true },
      { label: "Ledger lines", pools: [["treble", [...span("G3", "B3"), ...span("A5", "D6")]], ["bass", [...span("B1", "E2"), ...span("D4", "F4")]]] },
    ],
    make(level, { pick, random }) {
      const all = level.pools.flatMap(([clef, notes]) => notes.map((n) => ({ clef, n })));
      const { clef, n } = pick(all, (x) => `${x.clef} ${x.n}`);
      let name = n;
      if (level.accidentals) { const p = parse(n), a = any(["#", "b", ""], random); name = p.letter + a + p.octave; }
      return { item: `${clef} ${n}`, ask: "Play this note", answer: say(name), expect: { mode: "sequence", notes: [name] }, staff: { clef, show: true } };
    },
  },
  {
    id: "read-chord", group: "Read", title: "Chords",
    levels: [
      { label: "Triads on white keys", types: ["maj", "min"], roots: ["C", "D", "E", "F", "G", "A"], white: true },
      { label: "Major and minor", types: ["maj", "min"], roots: COMMON },
      { label: "Inversions", types: ["maj", "min"], roots: COMMON, inversions: [0, 1, 2] },
      { label: "All triads", types: TRIADS, roots: COMMON, inversions: [0, 1, 2] },
      { label: "Seventh chords", types: SEVENTHS, roots: COMMON },
    ],
    make(level, { pick, random }) {
      const allowed = (r, t) => { const c = chord(r + "4", t); return c && (!level.white || c.every((n) => !parse(n).acc)); };
      const type = pick(level.types.filter((t) => level.roots.some((r) => allowed(r, t))));
      const root = any(level.roots.filter((r) => allowed(r, type)), random);
      const inv = any(level.inversions || [0], random);
      return { item: type, ask: "Play this chord", answer: chordName(root, type) + (level.inversions ? `, ${INVERSIONS[inv]}` : ""), expect: { mode: "chord", notes: chord(root + "4", type, inv) }, staff: { clef: "treble", show: true } };
    },
  },
  {
    id: "read-interval", group: "Read", title: "Intervals",
    levels: [
      { label: "Thirds and fifths", set: ["m3", "M3", "P5"], roots: ["C", "D", "G"] },
      { label: "Up to a fifth", set: ["m2", "M2", "m3", "M3", "P4", "P5"], roots: NATURALS },
      { label: "Up to an octave", set: ["m2", "M2", "m3", "M3", "P4", "P5", "m6", "M6", "m7", "M7", "P8"], roots: NATURALS },
      { label: "Every interval, any note", set: Object.keys(INTERVALS), roots: ALL },
    ],
    // Copying the interval to a new note shows you recognized it, not just read it.
    make(level, { pick, random }) {
      const type = pick(level.set);
      const from = buildable(level.roots, (r) => above(r, type), random);
      const to = buildable(level.roots.filter((r) => r + "4" !== from), (r) => above(r, type), random);
      return { item: type, ask: `Play the same interval up from ${say(to)}`, answer: `${cap(INTERVALS[type][0])}: ${say(to)} to ${say(above(to, type))}`, expect: { mode: "interval", notes: [to, above(to, type)] }, staff: { clef: "treble", example: [from, above(from, type)] } };
    },
  },
  {
    id: "read-key", group: "Read", title: "Key signatures",
    levels: [
      { label: "Up to two sharps or flats", max: 2, modes: ["major"] },
      { label: "Up to four", max: 4, modes: ["major"] },
      { label: "All major keys", max: 7, modes: ["major"] },
      { label: "Major and minor", max: 7, modes: ["major", "minor"] },
    ],
    make(level, { pick }) {
      const all = level.modes.flatMap((mode) => Array.from({ length: level.max * 2 + 1 }, (_, i) => ({ mode, f: i - level.max })));
      const { mode, f } = pick(all, (x) => `${x.mode} ${x.f}`);
      const tonic = keyTonic(f, mode);
      return { item: `${mode} ${f}`, ask: `Play the home note of this ${mode} key`, answer: `${say(tonic)} ${mode}`, expect: { mode: "sequence", notes: [tonic + "4"] }, staff: { clef: "treble", key: f } };
    },
  },
  {
    id: "read-scale", group: "Read", title: "Scales",
    levels: [
      { label: "C, G and F major", types: ["major"], roots: EASY },
      { label: "Major scales", types: ["major"], roots: COMMON },
      { label: "Major and minor", types: ["major", "minor", "harmonic"], roots: COMMON },
      { label: "Minor scales and modes", types: ["minor", "harmonic", "melodic", "dorian", "mixolydian"], roots: COMMON },
    ],
    make(level, { pick, random }) {
      const type = pick(level.types), root = buildable(level.roots, (r) => scale(r, type), random);
      return { item: type, ask: "Play this scale", answer: `${say(root)} ${SCALES[type][0]}`, expect: { mode: "sequence", notes: scale(root, type) }, staff: { clef: "treble", show: true } };
    },
  },

  /* ---------- Build: it's named, play it ---------- */
  {
    id: "build-note", group: "Build", title: "Find the note",
    levels: [
      { label: "White keys", names: NATURALS },
      { label: "Sharps", names: ["C#", "D#", "F#", "G#", "A#", ...NATURALS] },
      { label: "Flats", names: ["Db", "Eb", "Gb", "Ab", "Bb", ...NATURALS] },
      { label: "Tricky names", names: ["E#", "B#", "Cb", "Fb", "F##", "C##", "Bbb", "Ebb", "F#", "Bb"] },
    ],
    make(level, { pick }) { const n = pick(level.names); return { item: n, ask: `Play ${say(n + "4")}`, answer: say(n + "4"), expect: { mode: "sequence", notes: [n + "4"] }, staff: { clef: "treble" } }; },
  },
  {
    id: "build-interval", group: "Build", title: "Intervals",
    levels: [
      { label: "Thirds and fifths", set: ["m3", "M3", "P5"], roots: ["C", "D", "G"] },
      { label: "Up to a fifth", set: ["m2", "M2", "m3", "M3", "P4", "P5"], roots: NATURALS },
      { label: "Up to an octave", set: ["m2", "M2", "m3", "M3", "P4", "P5", "m6", "M6", "m7", "M7", "P8"], roots: NATURALS },
      { label: "Every interval, any note", set: Object.keys(INTERVALS), roots: ALL },
      { label: "Going down", set: Object.keys(INTERVALS), roots: COMMON, down: true },
    ],
    make(level, { pick, random }) {
      const type = pick(level.set), dir = level.down ? -1 : 1;
      const root = buildable(level.roots, (r) => above(r, type, dir), random), other = above(root, type, dir);
      return { item: type, ask: `Play ${an(INTERVALS[type][0])} ${dir > 0 ? "up" : "down"} from ${say(root)}`, answer: `${say(root)} to ${say(other)}`, expect: { mode: "interval", notes: [root, other] }, staff: { clef: "treble" } };
    },
  },
  {
    id: "build-chord", group: "Build", title: "Chords",
    levels: [
      { label: "C, F and G major", types: ["maj"], roots: EASY },
      { label: "Major and minor, white-key roots", types: ["maj", "min"], roots: NATURALS },
      { label: "Major and minor, any root", types: ["maj", "min"], roots: ALL },
      { label: "Diminished and augmented", types: TRIADS, roots: COMMON },
      { label: "Inversions", types: ["maj", "min"], roots: COMMON, inversions: [1, 2] },
      { label: "Seventh chords", types: SEVENTHS, roots: COMMON },
    ],
    make(level, { pick, random }) {
      const all = level.types.flatMap((t) => level.roots.filter((r) => chord(r + "4", t)).map((r) => ({ r, t })));
      const { r, t } = pick(all, (x) => `${x.r} ${x.t}`), inv = any(level.inversions || [0], random);
      const notes = chord(r + "4", t, inv);
      return { item: `${r} ${t}`, ask: `Play ${chordName(r, t)}${inv ? `, ${INVERSIONS[inv]}` : ""}`, answer: notes.map(say).join(" "), expect: { mode: "chord", notes }, staff: { clef: "treble" } };
    },
  },
  {
    id: "build-scale", group: "Build", title: "Scales",
    levels: [
      { label: "C, G and F major", types: ["major"], roots: EASY },
      { label: "Major scales", types: ["major"], roots: COMMON },
      { label: "Natural minor", types: ["minor"], roots: ["A", "D", "E", "G", "C", "B"] },
      { label: "Harmonic and melodic minor", types: ["harmonic", "melodic"], roots: ["A", "D", "E", "G", "C", "B"] },
      { label: "Modes", types: ["dorian", "mixolydian"], roots: ["C", "D", "E", "F", "G", "A"] },
    ],
    make(level, { pick, random }) {
      const all = level.types.flatMap((t) => level.roots.map((r) => ({ r, t })));
      const { r, t } = pick(all, (x) => `${x.r} ${x.t}`);
      return { item: `${r} ${t}`, ask: `Play ${say(r + "4")} ${SCALES[t][0]}, going up`, answer: `${say(r + "4")} ${SCALES[t][0]}`, expect: { mode: "sequence", notes: scale(r + "4", t) }, staff: { clef: "treble" } };
    },
  },
  {
    id: "build-key", group: "Build", title: "Key signatures",
    levels: [
      { label: "Up to three sharps or flats", max: 3, modes: ["major"] },
      { label: "All major keys", max: 7, modes: ["major"] },
      { label: "Major and minor", max: 7, modes: ["major", "minor"] },
    ],
    make(level, { pick }) {
      const all = level.modes.flatMap((mode) => Array.from({ length: level.max * 2 + 1 }, (_, i) => ({ mode, f: i - level.max })).filter((x) => x.f));
      const { mode, f } = pick(all, (x) => `${x.mode} ${x.f}`), list = keyAccidentals(f);
      // Written where a key signature puts them.
      const octave = (l) => (f > 0 ? (l < "C" ? 4 : 5) : "BAGF".includes(l) ? 4 : 5);
      return { item: `${mode} ${f}`, ask: `Play the ${f > 0 ? "sharps" : "flats"} of ${say(keyTonic(f, mode) + "4")} ${mode}, in order`, answer: list.map((n) => say(n + "4")).join(" "), expect: { mode: "sequence", notes: list.map((n) => n + octave(n[0])) }, staff: { clef: "treble" } };
    },
  },

  /* ---------- Hear: it's played, play it back ---------- */
  {
    id: "hear-note", group: "Hear", title: "Notes",
    levels: [
      { label: "C, E or G", names: ["C4", "E4", "G4"] },
      { label: "C to G", names: span("C4", "G4") },
      { label: "White keys", names: span("C4", "C5") },
      { label: "Every key", names: ["C4", "Db4", "D4", "Eb4", "E4", "F4", "F#4", "G4", "Ab4", "A4", "Bb4", "B4", "C5"] },
    ],
    make(level, { pick }) { const n = pick(level.names); return { item: n, ask: "You'll hear C, then another note. Play the second one", answer: say(n), expect: { mode: "sequence", notes: [n] }, staff: { clef: "treble" }, hear: [{ notes: ["C4"], beats: 1.5 }, { notes: [n], beats: 2 }] }; },
  },
  {
    id: "hear-interval", group: "Hear", title: "Intervals",
    levels: [
      { label: "Second, third or fifth", set: ["M2", "M3", "P5"], roots: ["C"] },
      { label: "Up to a fifth", set: ["m2", "M2", "m3", "M3", "P4", "P5"], roots: EASY },
      { label: "Up to an octave", set: ["M2", "m3", "M3", "P4", "P5", "m6", "M6", "m7", "M7", "P8"], roots: NATURALS },
      { label: "Every interval, any note", set: Object.keys(INTERVALS).filter((i) => i !== "d5"), roots: COMMON },
    ],
    make(level, { pick, random }) {
      const type = pick(level.set), root = buildable(level.roots, (r) => above(r, type), random), top = above(root, type);
      return { item: type, ask: `Play both notes. The first is ${say(root)}`, answer: `${cap(INTERVALS[type][0])}: ${say(root)} to ${say(top)}`, expect: { mode: "interval", notes: [root, top] }, staff: { clef: "treble" }, hear: [...oneAfterAnother([root, top], 1.2), { notes: [root, top], beats: 2 }] };
    },
  },
  {
    id: "hear-chord", group: "Hear", title: "Chords",
    levels: [
      { label: "Major or minor", types: ["maj", "min"], roots: ["C"] },
      { label: "Major or minor, moving", types: ["maj", "min"], roots: NATURALS },
      { label: "All triads", types: TRIADS, roots: ["C", "D", "F", "G", "A"] },
      { label: "Seventh chords", types: SEVENTHS, roots: ["C", "D", "F", "G"] },
    ],
    make(level, { pick, random }) {
      const type = pick(level.types), root = buildable(level.roots, (r) => chord(r, type), random), notes = chord(root, type);
      return { item: type, ask: `Play the chord you hear. It's built on ${say(root)}`, answer: chordName(root, type), expect: { mode: "chord", notes }, staff: { clef: "treble" }, hear: [{ notes, beats: 2 }, ...oneAfterAnother(notes, 0.7)] };
    },
  },
  {
    id: "hear-scale", group: "Hear", title: "Scales",
    levels: [
      { label: "Major or natural minor", types: ["major", "minor"], roots: ["C"] },
      { label: "Three kinds of minor", types: ["minor", "harmonic", "melodic"], roots: ["C", "A", "D"] },
      { label: "Modes too", types: Object.keys(SCALES), roots: ["C", "D", "G"] },
    ],
    make(level, { pick, random }) {
      const type = pick(level.types), root = any(level.roots, random) + "4", notes = scale(root, type);
      return { item: type, ask: `Play back the scale. It starts on ${say(root)}`, answer: `${say(root)} ${SCALES[type][0]}`, expect: { mode: "sequence", notes }, staff: { clef: "treble" }, hear: oneAfterAnother(notes, 0.7) };
    },
  },
];
function cap(s) { return s[0].toUpperCase() + s.slice(1); }

export const byId = (id) => EXERCISES.find((e) => e.id === id);
