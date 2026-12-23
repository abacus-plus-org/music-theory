import { parseNote } from "./notes.js";

export function parseBar(text) {
  return text.trim().split(/\s+/).map((t) => {
    const [name, beats] = t.split(":");
    parseNote(name);
    return { name, beats: beats ? Number(beats) : 1 };
  });
}

// Adds what each step can assume: every note taught up to and including it.
export function prepareUnit(raw) {
  const known = [];
  const steps = raw.steps.map((step) => {
    known.push(...step.new);
    return { ...step, notes: [...known], melody: { ...step.melody, bars: step.melody.bars.map(parseBar) } };
  });
  return { ...raw, steps };
}

export function validateUnit(raw) {
  const problems = [];
  for (const step of prepareUnit(raw).steps) {
    const allowed = new Set(step.notes);
    const lo = parseNote(step.keyboard.low).midi, hi = parseNote(step.keyboard.high).midi;
    for (const n of step.notes) {
      const m = parseNote(n).midi;
      if (m < lo || m > hi) problems.push(`${step.id}: ${n} is off the on-screen keyboard`);
    }
    step.learn.forEach((p, i) => p.play.forEach((n) => {
      if (!allowed.has(n)) problems.push(`${step.id}: lesson page ${i + 1} uses ${n} before it is taught`);
    }));
    step.melody.bars.forEach((bar, i) => {
      const beats = bar.reduce((a, n) => a + n.beats, 0);
      if (beats !== 4) problems.push(`${step.id}: melody bar ${i + 1} has ${beats} beats`);
      bar.forEach((n) => {
        if (!allowed.has(n.name)) problems.push(`${step.id}: melody uses ${n.name} before it is taught`);
      });
    });
  }
  return problems;
}
