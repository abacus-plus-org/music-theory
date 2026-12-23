import test from "node:test";
import assert from "node:assert/strict";
import { createParser } from "../input/parse.js";
import { parse, midiOf, midiName, spell, above, scale, chord, keyTonic, keyAccidentals, say } from "../theory/music.js";
import { createJudge } from "../theory/judge.js";
import { emptyProgress, picker, update } from "../theory/adapt.js";
import { EXERCISES } from "../exercises/index.js";

const down = (judge, ...notes) => notes.map((n) => judge.down(typeof n === "string" ? midiOf(n) : n).status).at(-1);

test("MIDI bytes", () => {
  const p = createParser();
  assert.equal(p([0x90, 60, 90]).type, "noteon");
  assert.equal(p([0xf8]), null);
  assert.equal(p([62, 80]).note, 62);
  assert.equal(p([0x90, 60, 0]).type, "noteoff");
});

test("spelling", () => {
  assert.deepEqual(scale("Eb4", "major"), ["Eb4", "F4", "G4", "Ab4", "Bb4", "C5", "D5", "Eb5"]);
  assert.deepEqual(scale("A4", "harmonic"), ["A4", "B4", "C5", "D5", "E5", "F5", "G#5", "A5"]);
  assert.deepEqual(chord("F#4", "min"), ["F#4", "A4", "C#5"]);
  assert.deepEqual(chord("C4", "maj", 1), ["E4", "G4", "C5"]);
  assert.deepEqual(chord("C4", "dim7"), ["C4", "Eb4", "Gb4", "Bbb4"]);
  assert.equal(above("B4", "P5"), "F#5");
  assert.equal(above("C4", "m3", -1), "A3");
  assert.equal(above("Db4", "d5"), "Abb4");
  assert.equal(midiOf("Cb4"), 59);
  assert.equal(spell(parse("B3").position, 60), "B#3");
  assert.equal(say("Bbb4"), "B𝄫");
  assert.equal(say("Bb4"), "B♭");
  assert.equal(midiName(61, true), "Db4");
  assert.equal(keyTonic(-3), "Eb");
  assert.equal(keyTonic(3, "minor"), "F#");
  assert.deepEqual(keyAccidentals(-3), ["Bb", "Eb", "Ab"]);
});

test("chords: any octave and spacing, but the right note at the bottom", () => {
  const c = { mode: "chord", notes: ["C4", "E4", "G4"] };
  assert.equal(down(createJudge(c), "C3", "E3", "G3"), "right");
  assert.equal(down(createJudge(c), "C3", "G3", "E4"), "right");
  assert.equal(down(createJudge(c), "C4", "E4"), "progress");
  assert.equal(down(createJudge(c), "E4", "G4", "C5"), "hint");
  assert.equal(down(createJudge(c), "C4", "Eb4"), "wrong");
  const j = createJudge(c);
  j.down(60); j.down(64); j.up(60);
  assert.equal(j.down(67).status, "progress", "all notes must be held together");
});

test("intervals: together or apart, either order, in the right direction", () => {
  const i = { mode: "interval", notes: ["C4", "G4"] };
  assert.equal(down(createJudge(i), "C4", "G4"), "right");
  assert.equal(down(createJudge(i), "G5", "C5"), "right");
  assert.equal(down(createJudge(i), "C4", "G3"), "hint");
  assert.equal(down(createJudge(i), "C4", "F4"), "wrong");
  assert.equal(down(createJudge({ mode: "interval", notes: ["C4", "C5"] }), "C5", "C4"), "right");
  assert.equal(down(createJudge({ mode: "interval", notes: ["C4", "F3"] }), "C4", "F3"), "right");
});

test("levels move up when it's easy and down when it's not; a pinned level stays", () => {
  let p = emptyProgress(), change;
  for (let i = 0; i < 8; i++) ({ progress: p, change } = update(p, { item: "x", firstTry: true, ms: 900 }, 3));
  assert.deepEqual([p.level, change], [1, 1]);
  for (let i = 0; i < 6; i++) ({ progress: p, change } = update(p, { item: "x", firstTry: false, ms: 900 }, 3));
  assert.deepEqual([p.level, change], [0, -1]);
  p.auto = false;
  for (let i = 0; i < 20; i++) ({ progress: p } = update(p, { item: "x", firstTry: true, ms: 900 }, 3));
  assert.equal(p.level, 0);
});

test("missed items come back more", () => {
  let p = emptyProgress();
  for (const [item, firstTry] of [["a", false], ["b", true], ["b", true], ["c", true], ["c", true]]) ({ progress: p } = update(p, { item, firstTry, ms: 1000 }, 1));
  const n = { a: 0, b: 0, c: 0 };
  let last = null;
  for (let i = 0; i < 2000; i++) { last = picker(p, last)(["a", "b", "c"]); n[last]++; }
  assert.ok(n.a > n.b * 1.4 && n.a > n.c * 1.4, JSON.stringify(n));
});

test("every exercise at every level makes answerable questions", () => {
  for (const ex of EXERCISES) ex.levels.forEach((level, l) => {
    let last = null;
    for (let i = 0; i < 300; i++) {
      const q = ex.make(level, { pick: picker(emptyProgress(), last), random: Math.random });
      const where = `${ex.id} level ${l + 1}: ${q.ask}`;
      last = q.item;
      assert.ok(q.item && q.ask && q.answer && !/undefined|null/.test(q.ask + q.answer), where);
      const judge = createJudge(q.expect);
      assert.equal(down(judge, ...q.expect.notes), "right", where);
      for (const n of q.expect.notes) assert.ok(midiOf(n) >= 33 && midiOf(n) <= 88, where + " " + n);
      if (q.expect.mode !== "sequence") assert.equal(new Set(q.expect.notes.map(midiOf)).size, q.expect.notes.length, where);
    }
  });
  assert.equal(new Set(EXERCISES.map((e) => e.id)).size, EXERCISES.length);
});
