// Notes, intervals, scales, chords and keys, always with correct spelling.
// C4 is middle C, MIDI 60.
const LETTERS = "CDEFGAB";
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
const ACC = { bb: -2, b: -1, "": 0, "#": 1, "##": 2 };
const ACC_NAME = { "-2": "bb", "-1": "b", 0: "", 1: "#", 2: "##" };

export function parse(name) {
  const m = /^([A-G])(##|#|bb|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error("Not a note: " + name);
  const letter = LETTERS.indexOf(m[1]), octave = Number(m[3]), acc = m[2] || "";
  return { name, letter: m[1], acc, octave, midi: 12 * (octave + 1) + NATURAL[letter] + ACC[acc], position: octave * 7 + letter };
}
export const midiOf = (name) => parse(name).midi;

// The note at a staff position that sounds as `midi`, or null if it would need three accidentals.
export function spell(position, midi) {
  const octave = Math.floor(position / 7), letter = position - octave * 7;
  const acc = midi - (12 * (octave + 1) + NATURAL[letter]);
  return Math.abs(acc) > 2 ? null : LETTERS[letter] + ACC_NAME[acc] + octave;
}
const SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
export const midiName = (midi, flats = false) => (flats ? FLAT : SHARP)[midi % 12] + (Math.floor(midi / 12) - 1);
export const isBlack = (midi) => SHARP[midi % 12].length > 1;

const symbols = (s) => s.replace("##", "𝄪").replace("bb", "𝄫").replace("#", "♯").replace("b", "♭");
export const say = (name) => name[0] + symbols(name.slice(1).replace(/-?\d+$/, ""));

// [name, letters moved, half steps]
export const INTERVALS = {
  m2: ["minor second", 1, 1], M2: ["major second", 1, 2], m3: ["minor third", 2, 3], M3: ["major third", 2, 4],
  P4: ["perfect fourth", 3, 5], A4: ["augmented fourth", 3, 6], d5: ["diminished fifth", 4, 6], P5: ["perfect fifth", 4, 7],
  m6: ["minor sixth", 5, 8], M6: ["major sixth", 5, 9], m7: ["minor seventh", 6, 10], M7: ["major seventh", 6, 11], P8: ["octave", 7, 12],
};
export function above(root, interval, direction = 1) {
  const [, steps, semis] = INTERVALS[interval], r = parse(root);
  return spell(r.position + direction * steps, r.midi + direction * semis);
}

const stack = (root, shape) => {
  const r = parse(root), notes = shape.map(([steps, semis]) => spell(r.position + steps, r.midi + semis));
  return notes.includes(null) ? null : notes;
};

const deg = (...semis) => semis.map((s, i) => [i, s]);
export const SCALES = {
  major: ["major", deg(0, 2, 4, 5, 7, 9, 11, 12)],
  minor: ["natural minor", deg(0, 2, 3, 5, 7, 8, 10, 12)],
  harmonic: ["harmonic minor", deg(0, 2, 3, 5, 7, 8, 11, 12)],
  melodic: ["melodic minor", deg(0, 2, 3, 5, 7, 9, 11, 12)],
  dorian: ["Dorian", deg(0, 2, 3, 5, 7, 9, 10, 12)],
  mixolydian: ["Mixolydian", deg(0, 2, 4, 5, 7, 9, 10, 12)],
};
export const scale = (root, type) => stack(root, SCALES[type][1]);

const thirds = (...semis) => semis.map((s, i) => [i * 2, s]);
export const CHORDS = {
  maj: ["major", thirds(0, 4, 7)], min: ["minor", thirds(0, 3, 7)], dim: ["diminished", thirds(0, 3, 6)], aug: ["augmented", thirds(0, 4, 8)],
  maj7: ["major seventh", thirds(0, 4, 7, 11)], dom7: ["dominant seventh", thirds(0, 4, 7, 10)], min7: ["minor seventh", thirds(0, 3, 7, 10)],
  hdim7: ["half-diminished seventh", thirds(0, 3, 6, 10)], dim7: ["diminished seventh", thirds(0, 3, 6, 9)],
};
export const INVERSIONS = ["root position", "first inversion", "second inversion", "third inversion"];
const octaveUp = (name) => { const p = parse(name); return p.letter + p.acc + (p.octave + 1); };
export function chord(root, type, inversion = 0) {
  const notes = stack(root, CHORDS[type][1]);
  return notes && [...notes.slice(inversion), ...notes.slice(0, inversion).map(octaveUp)];
}

// Key signatures by number of sharps (positive) or flats (negative).
const MAJOR = ["Cb", "Gb", "Db", "Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E", "B", "F#", "C#"];
const MINOR = ["Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E", "B", "F#", "C#", "G#", "D#", "A#"];
export const keyTonic = (fifths, mode = "major") => (mode === "major" ? MAJOR : MINOR)[fifths + 7];
export const keyAccidentals = (fifths) => (fifths > 0 ? [..."FCGDAEB"].slice(0, fifths).map((l) => l + "#") : [..."BEADGCF"].slice(0, -fifths).map((l) => l + "b"));
