import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import net from "node:net";
import { createParser } from "../input/parse.js";
import { parseNote, midiName, judge, letterOf } from "../theory/notes.js";
import { record, pickNext, learned, buildCheck, nextReview, median } from "../theory/drill.js";
import { validateUnit, prepareUnit } from "../theory/curriculum.js";

const unit = JSON.parse(readFileSync(new URL("../curriculum/treble-staff.json", import.meta.url)));

test("MIDI bytes: note-on with velocity 0 is a note-off; running status survives clock bytes", () => {
  const p = createParser();
  assert.deepEqual(p([0x90, 60, 90]), { type: "noteon", note: 60, velocity: 90 });
  assert.equal(p([0xf8]), null);
  assert.deepEqual(p([62, 80]), { type: "noteon", note: 62, velocity: 80 });
  assert.equal(p([0x93, 60, 0]).type, "noteoff");
  assert.equal(p([0x80, 60, 64]).type, "noteoff");
  assert.equal(p([0xf0, 1, 2, 0xf7]), null);
  assert.equal(p([60, 90]), null);
});

test("note names", () => {
  assert.equal(parseNote("C4").midi, 60);
  assert.equal(parseNote("Bb3").midi, 58);
  assert.equal(parseNote("Cb4").midi, 59);
  assert.equal(parseNote("B#3").midi, 60);
  assert.equal(midiName(84), "C6");
  assert.equal(letterOf("Bb3"), "B♭");
  for (let m = 21; m <= 108; m++) assert.equal(parseNote(midiName(m)).midi, m);
});

test("judging separates wrong octave from wrong note", () => {
  assert.equal(judge("G4", 67).result, "right");
  assert.deepEqual(judge("G4", 55), { result: "octave", octaves: -1 });
  assert.equal(judge("G4", 55, { anyOctave: true }).result, "right");
  assert.equal(judge("G4", 66, { anyOctave: true }).result, "wrong");
});

test("missed notes come up more often, and never twice in a row", () => {
  const notes = ["C4", "D4", "E4"];
  let stats = { C4: record(null, false, 1000) };
  for (const n of ["D4", "E4"]) for (let i = 0; i < 3; i++) stats[n] = record(stats[n], true, 1000);
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const seen = { C4: 0, D4: 0, E4: 0 };
  let last = null;
  for (let i = 0; i < 600; i++) { const n = pickNext(notes, stats, { last, random }); assert.notEqual(n, last); seen[n]++; last = n; }
  assert.ok(seen.C4 > seen.D4 * 1.3, JSON.stringify(seen));
  assert.equal(learned(notes, stats), false);
  assert.equal(learned(["D4", "E4"], stats), true);
});

test("checks cover every note without repeats", () => {
  for (const step of prepareUnit(unit).steps) for (let i = 0; i < 200; i++) {
    const list = buildCheck(step.notes, unit.check.count);
    assert.equal(list.length, unit.check.count);
    if (step.notes.length <= unit.check.count) assert.equal(new Set(list).size, step.notes.length);
    list.forEach((n, j) => j && assert.notEqual(n, list[j - 1]));
  }
});

test("reviews spread out when passed and tighten when missed", () => {
  assert.equal(nextReview(null, true, 0).days, 2);
  assert.equal(nextReview({ days: 2 }, true, 0).days, 4);
  assert.equal(nextReview({ days: 8 }, false, 0).days, 1);
  assert.equal(median([3, 1, 2, 10]), 2.5);
});

test("curriculum only uses notes already taught, in full bars", () => assert.deepEqual(validateUnit(unit), []));

test("the Linux bridge refuses unknown websites", async () => {
  const port = 18788;
  const child = spawn("python3", [new URL("../tools/midi-bridge.py", import.meta.url).pathname, "--port", String(port)]);
  await new Promise((r) => child.stdout.once("data", r));
  const ask = (origin) => new Promise((resolve, reject) => {
    const s = net.connect(port, "127.0.0.1", () => s.write(
      `GET / HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: abc\r\n${origin ? `Origin: ${origin}\r\n` : ""}\r\n`));
    s.once("data", (d) => { resolve(d.toString().split(" ")[1]); s.destroy(); });
    s.once("error", reject);
  });
  try {
    assert.equal(await ask("http://localhost:8000"), "101");
    assert.equal(await ask("https://abacus-plus-org.github.io"), "101");
    assert.equal(await ask("https://evil.example"), "403");
    assert.equal(await ask("http://localhost.evil.example"), "403");
    assert.equal(await ask("null"), "403");
  } finally { child.kill(); }
});
