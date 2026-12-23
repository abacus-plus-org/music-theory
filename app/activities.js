// The four parts of a step, plus review. Each takes the shared `ctx` and returns
// { root, note(midi), cleanup? }. note() gets every key press, from any source.
import { el } from "./dom.js";
import { staffRow, staffMelody, canShow } from "./staff.js";
import { judge, letterOf, midiName, parseNote } from "../theory/notes.js";
import { record, pickNext, learned, buildCheck, median, nextReview, STREAK_GOAL } from "../theory/drill.js";

const OCTAVE_TIP_AFTER = 3;
const ghostOf = (midi) => { const n = midiName(midi); return !n.includes("#") && canShow(n) ? n : null; };
const seconds = (ms) => (ms / 1000).toFixed(1) + " s";

function feedbackLine() {
  const node = el("p", { class: "feedback", role: "status", "aria-live": "polite" });
  return { node, set(text, kind = "") { node.textContent = text; node.className = "feedback " + kind; } };
}

// "Right letter, wrong octave" isn't a reading mistake, so it never counts against anyone.
function octaveMessages() {
  let run = 0;
  return {
    reset() { run = 0; },
    text(octaves) {
      run++;
      const where = octaves > 0 ? "lower" : "higher";
      if (run >= OCTAVE_TIP_AFTER) {
        return `Right letter again, but it should be ${where}. If your keyboard has octave buttons, press Octave ${octaves > 0 ? "−" : "+"}, or turn on "Any octave" in Settings.`;
      }
      const n = Math.abs(octaves);
      return `Right letter, wrong octave. Play it ${n === 1 ? "one octave" : n + " octaves"} ${where}.`;
    },
  };
}

const actions = (...buttons) => el("div", { class: "actions" }, ...buttons);
const button = (text, onclick, cls = "primary") => el("button", { type: "button", class: cls, onclick }, text);

function resultCard(title, text, ...buttons) {
  return el("div", { class: "result" }, el("h2", { tabindex: "-1" }, title), el("p", {}, text), actions(...buttons));
}

export function learn(ctx, step) {
  let page = 0, at = 0;
  const fb = feedbackLine(), oct = octaveMessages();
  const root = el("div", { class: "activity" });

  function draw(focus) {
    const p = step.learn[page];
    const done = at >= p.play.length;
    const last = page === step.learn.length - 1;
    const notes = p.play.map((name, i) => ({ name, label: true, state: i < at ? "right" : i === at ? "current" : "" }));
    const next = el("button", { type: "button", class: "primary", disabled: !done, onclick: () => {
      if (last) { ctx.store.setStep(step.id, { learn: true }); ctx.store.log({ kind: "learn", step: step.id }); ctx.go("practice"); }
      else { page++; at = 0; oct.reset(); fb.set("Play the highlighted note."); draw(true); }
    } }, last ? "Start practice" : "Next");
    root.replaceChildren(
      el("p", { class: "count" }, `${page + 1} of ${step.learn.length}`),
      el("h2", { tabindex: "-1" }, p.title),
      el("p", { class: "prose" }, p.text),
      el("div", { class: "paper" }, staffRow(notes, { label: "Treble staff showing " + p.play.map(letterOf).join(", ") })),
      fb.node,
      actions(page > 0 && button("Back", () => { page--; at = 0; fb.set("Play the highlighted note."); draw(true); }, "quiet"), next),
    );
    ctx.keyboard.hint(done ? null : p.play[at]);
    if (done) next.focus({ preventScroll: true });
    else if (focus) root.querySelector("h2").focus({ preventScroll: true });
  }

  fb.set("Play the highlighted note.");
  draw();
  return {
    root,
    note(midi) {
      const p = step.learn[page];
      if (at >= p.play.length) return;
      const v = judge(p.play[at], midi, ctx.store.data.settings);
      if (v.result === "right") {
        at++;
        oct.reset();
        fb.set(at >= p.play.length ? "That's it." : "Yes. Now the next one.", "good");
        draw();
      } else if (v.result === "octave") fb.set(oct.text(v.octaves), "hintline");
      else fb.set(`That was ${letterOf(midiName(midi))}. Play ${letterOf(p.play[at])}, marked on the keys.`, "bad");
    },
  };
}

export function practice(ctx, step) {
  const { store } = ctx;
  const session = {}; // streaks start again each time, so practice always means something
  let target = null, shownAt = 0, misses = 0, waiting = false, ghost = null, timer = null, answered = 0, finished = false;
  const fb = feedbackLine(), oct = octaveMessages();
  const paper = el("div", { class: "paper prompt" });
  const pips = el("div", { class: "pips" });
  const root = el("div", { class: "activity" },
    el("h2", { tabindex: "-1" }, "Play the note you see"), paper, fb.node, pips);

  function draw() { paper.replaceChildren(staffRow([{ name: target, state: waiting ? "right" : "" }], { ghost, label: "Treble staff with one note to read" })); }
  function drawPips() {
    pips.replaceChildren(...step.new.map((n) => {
      const s = Math.min((session[n] || { streak: 0 }).streak, STREAK_GOAL);
      return el("div", { class: "pip" + (s >= STREAK_GOAL ? " full" : ""), role: "img", "aria-label": `${letterOf(n)}: ${s} of ${STREAK_GOAL} in a row` },
        el("span", { class: "pip-name" }, letterOf(n)), el("span", { class: "dots" }, ...[0, 1, 2].map((i) => el("i", { class: i < s ? "on" : "" }))));
    }));
  }
  function ask() {
    target = pickNext(step.notes, session, { last: target, newNotes: step.new });
    misses = 0; waiting = false; ghost = null; shownAt = performance.now();
    oct.reset();
    ctx.keyboard.hint(null);
    draw();
  }
  function finish() {
    finished = true;
    const times = Object.values(session).flatMap((s) => s.times);
    store.setStep(step.id, { practice: true });
    store.log({ kind: "practice", step: step.id, answers: answered, medianMs: median(times) });
    ctx.keyboard.hint(null);
    root.replaceChildren(resultCard("You've got these", `Three in a row on every new note. You usually answered in ${seconds(median(times) || 0)}.`,
      button("Keep practicing", () => ctx.go("practice"), "quiet"), button("Play a tune", () => ctx.go("tune"))));
    root.querySelector(".primary").focus();
  }

  fb.set("Get each new note right three times in a row.");
  ask();
  drawPips();
  return {
    root,
    cleanup: () => clearTimeout(timer),
    note(midi) {
      if (waiting || finished) return;
      const v = judge(target, midi, store.data.settings);
      if (v.result === "octave") { fb.set(oct.text(v.octaves), "hintline"); return; }
      if (v.result === "wrong") {
        misses++;
        ghost = ghostOf(midi);
        fb.set(misses === 1 ? `That was ${letterOf(midiName(midi))}. Try again.` : `This one is ${letterOf(target)}, marked on the keys.`, "bad");
        if (misses > 1) ctx.keyboard.hint(target);
        draw();
        return;
      }
      const ms = performance.now() - shownAt;
      answered++;
      session[target] = record(session[target], misses === 0, ms);
      store.data.notes[target] = record(store.data.notes[target], misses === 0, ms);
      store.save();
      waiting = true;
      ghost = null;
      fb.set(misses === 0 ? `Yes, ${letterOf(target)}.` : `${letterOf(target)}. It'll come around again.`, "good");
      draw();
      drawPips();
      timer = setTimeout(learned(step.new, session) ? finish : ask, misses === 0 ? 450 : 900);
    },
  };
}

export function tune(ctx, step) {
  const { melody } = step;
  const notes = melody.bars.flat();
  let at = 0, slips = 0, stop = null;
  const fb = feedbackLine(), oct = octaveMessages();
  const sheet = el("div", { class: "paper sheet" });
  const buttons = el("div", { class: "actions" });
  const root = el("div", { class: "activity wide" },
    el("h2", { tabindex: "-1" }, melody.title), el("p", { class: "credit" }, melody.credit), sheet, fb.node, buttons);
  const perLine = () => (window.innerWidth < 640 ? 2 : 4);

  function draw(playing = -1) {
    const states = notes.map((_, i) => (playing >= 0 ? (i === playing ? "current" : "") : i < at ? "right" : i === at ? "current" : ""));
    sheet.replaceChildren(staffMelody(melody.bars, { perLine: perLine(), states, label: melody.title }));
    const now = sheet.querySelector(".current");
    if (now) now.closest("svg").scrollIntoView({ block: "nearest" });
  }
  function stopListening() { if (stop) stop(); stop = null; draw(); drawButtons(); }
  function listen() {
    stop = ctx.sound.play(notes.map((n) => ({ midi: parseNote(n.name).midi, beats: n.beats })), melody.tempo, (i) => draw(i), stopListening);
    drawButtons();
  }
  function restart() { if (stop) stop(); stop = null; at = 0; slips = 0; fb.set("The music waits for you. Take your time."); draw(); drawButtons(); }
  function drawButtons() {
    const done = at >= notes.length;
    buttons.replaceChildren(
      stop ? button("Stop", stopListening, "quiet") : button("Listen", listen, "quiet"),
      ...(done ? [button("Play it again", restart, "quiet"), button("Take the check", () => ctx.go("check"))] : at > 0 ? [button("Start over", restart, "quiet")] : []),
    );
  }

  restart();
  const onResize = () => draw();
  window.addEventListener("resize", onResize);
  return {
    root,
    cleanup() { window.removeEventListener("resize", onResize); if (stop) stop(); },
    note(midi) {
      if (stop) stopListening();
      if (at >= notes.length) return;
      const want = notes[at].name;
      const v = judge(want, midi, ctx.store.data.settings);
      if (v.result === "octave") { fb.set(oct.text(v.octaves), "hintline"); return; }
      if (v.result === "wrong") {
        slips++;
        fb.set(`That was ${letterOf(midiName(midi))}. Look again at the highlighted note.`, "bad");
        return;
      }
      at++;
      oct.reset();
      if (at >= notes.length) {
        ctx.store.setStep(step.id, { tune: true });
        ctx.store.log({ kind: "tune", step: step.id, notes: notes.length, slips });
        fb.set(slips === 0 ? "You read the whole tune without a slip." : `You read the whole tune, with ${slips} ${slips === 1 ? "slip" : "slips"}.`, "good");
      } else fb.set("");
      draw();
      if (at === 1 || at >= notes.length) drawButtons();
    },
  };
}

function test(ctx, { notes, count, title, onDone }) {
  const list = buildCheck(notes, count);
  const missed = [], times = [];
  let i = 0, shownAt = performance.now(), waiting = false, timer = null, over = false;
  const fb = feedbackLine(), oct = octaveMessages();
  const paper = el("div", { class: "paper prompt" });
  const counter = el("p", { class: "count" });
  const root = el("div", { class: "activity" }, counter, el("h2", { tabindex: "-1" }, title), paper, fb.node);

  function draw(state = "", ghost = null) {
    counter.textContent = `${i + 1} of ${count}`;
    paper.replaceChildren(staffRow([{ name: list[i], state }], { ghost, label: "Treble staff with one note to read" }));
  }
  function next() {
    i++;
    waiting = false;
    if (i >= count) { over = true; root.replaceChildren(onDone({ right: count - missed.length, missed, medianMs: median(times) })); const b = root.querySelector(".primary"); if (b) b.focus(); return; }
    shownAt = performance.now();
    fb.set("");
    draw();
  }

  fb.set("One try each, no hints.");
  draw();
  return {
    root,
    cleanup: () => clearTimeout(timer),
    note(midi) {
      if (waiting || over) return;
      const v = judge(list[i], midi, ctx.store.data.settings);
      if (v.result === "octave") { fb.set(oct.text(v.octaves), "hintline"); return; }
      oct.reset();
      const ok = v.result === "right";
      const ms = performance.now() - shownAt;
      ctx.store.data.notes[list[i]] = record(ctx.store.data.notes[list[i]], ok, ms);
      ctx.store.save();
      if (ok) times.push(ms); else missed.push(list[i]);
      waiting = true;
      const played = midiName(midi);
      draw(ok ? "right" : "", ok ? null : ghostOf(midi));
      fb.set(ok ? "Yes." : `That was ${letterOf(played)}. This note is ${letterOf(list[i])}.`, ok ? "good" : "bad");
      timer = setTimeout(next, ok ? 400 : 1400);
    },
  };
}

const missedText = (missed) => (missed.length ? ` Look again at ${[...new Set(missed)].map(letterOf).join(", ")}.` : "");

export function check(ctx, step) {
  const { count, pass } = ctx.unit.check;
  return test(ctx, { notes: step.notes, count, title: "Check: name it by playing it", onDone(r) {
    const passed = r.right >= pass;
    const { store } = ctx;
    store.log({ kind: "check", step: step.id, right: r.right, of: count, passed, medianMs: r.medianMs, missed: r.missed });
    const speed = r.medianMs ? ` You usually answered in ${seconds(r.medianMs)}.` : "";
    if (!passed) {
      return resultCard(`${r.right} of ${count}`, `You need ${pass} to move on.${missedText(r.missed)}`,
        button("Try again", () => ctx.go("check"), "quiet"), button("Practice first", () => ctx.go("practice")));
    }
    if (!store.step(step.id).check) {
      store.data.review[ctx.unit.id] = nextReview(null, true, Date.now());
      store.setStep(step.id, { check: true });
    }
    const steps = ctx.unit.steps, following = steps[steps.indexOf(step) + 1];
    return resultCard(`${r.right} of ${count}. Passed.`,
      (following ? "The next step is open." : "You can read every natural note from middle C to top G. Come back in two days for a short review.") + speed + missedText(r.missed),
      button("All steps", () => ctx.home(), following ? "quiet" : "primary"), following && button(`Next: ${following.title}`, () => ctx.go("learn", following.id)));
  } });
}

export function review(ctx) {
  const { count, pass } = ctx.unit.review;
  const passedSteps = ctx.unit.steps.filter((s) => ctx.store.step(s.id).check);
  if (!passedSteps.length) return { root: resultCard("Nothing to review yet", "Pass your first check and a review will appear two days later.", button("All steps", () => ctx.home())), note() {} };
  const notes = passedSteps[passedSteps.length - 1].notes;
  return test(ctx, { notes, count, title: "Review: do you still have them?", onDone(r) {
    const passed = r.right >= pass;
    const { store } = ctx;
    const plan = nextReview(store.data.review[ctx.unit.id], passed, Date.now());
    store.data.review[ctx.unit.id] = plan;
    store.log({ kind: "review", unit: ctx.unit.id, right: r.right, of: count, passed, medianMs: r.medianMs, missed: r.missed });
    return resultCard(`${r.right} of ${count}`, `Next review in ${plan.days === 1 ? "one day" : plan.days + " days"}.${missedText(r.missed)}`, button("All steps", () => ctx.home()));
  } });
}
