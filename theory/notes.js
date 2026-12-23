// Note names, MIDI numbers and staff positions. C4 is middle C, MIDI 60.
const LETTERS = "CDEFGAB";
const SEMITONES = [0, 2, 4, 5, 7, 9, 11];
const ACCIDENTALS = { "": 0, "#": 1, b: -1, "##": 2, bb: -2 };

export function parseNote(name) {
  const m = /^([A-G])(##|#|bb|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error("Not a note: " + name);
  const letter = LETTERS.indexOf(m[1]);
  const octave = Number(m[3]);
  return {
    name,
    letter: m[1],
    accidental: m[2] || "",
    octave,
    midi: 12 * (octave + 1) + SEMITONES[letter] + ACCIDENTALS[m[2] || ""],
    position: octave * 7 + letter, // counts lines and spaces, so accidentals don't move it
  };
}

const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const midiName = (midi) => SHARP_NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
export const isBlack = (midi) => SHARP_NAMES[midi % 12].length > 1;
export const pretty = (name) => name.replace("##", "𝄪").replace("#", "♯").replace(/([A-G])b/, "$1♭");
export const letterOf = (name) => pretty(name.replace(/-?\d+$/, ""));

// "right" | "octave" (right key, wrong octave) | "wrong"
export function judge(targetName, playedMidi, { anyOctave = false } = {}) {
  const target = parseNote(targetName).midi;
  if (playedMidi === target) return { result: "right", octaves: 0 };
  const diff = playedMidi - target;
  if (diff % 12 === 0) return { result: anyOctave ? "right" : "octave", octaves: diff / 12 };
  return { result: "wrong", octaves: 0 };
}
