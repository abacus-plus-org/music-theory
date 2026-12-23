import { el } from "./dom.js";
import { MidiInput } from "../input/midi.js";
import { createKeyboard } from "./keyboard.js";
import { Sound } from "./sound.js";
import { Store } from "./store.js";
import { prepareUnit } from "../theory/curriculum.js";
import { midiName, pretty } from "../theory/notes.js";
import * as activities from "./activities.js";

const PARTS = [["learn", "Learn"], ["practice", "Practice"], ["tune", "Play a tune"], ["check", "Check"]];
const store = new Store(), sound = new Sound(), midi = new MidiInput();
const main = document.getElementById("main");
const dock = document.getElementById("dock");
const chip = document.getElementById("connection");
let unit, keyboards = [], activity = null, keyboard = null, monitor = null;
const recent = []; // last few MIDI presses, for the settings page and reports

sound.enabled = store.data.settings.sound;

/* ---------- input: every source ends up here ---------- */
function noteOn(note, velocity) {
  sound.on(note, velocity);
  if (keyboard) keyboard.press(note, true);
  if (activity) activity.note(note);
}
function noteOff(note) {
  sound.off(note);
  if (keyboard) keyboard.press(note, false);
}
midi.addEventListener("noteon", ({ detail: d }) => {
  recent.unshift({ note: midiName(d.note), midi: d.note, velocity: d.velocity, device: d.device });
  recent.length = Math.min(recent.length, 8);
  noteOn(d.note, d.velocity);
  if (monitor) monitor();
});
midi.addEventListener("noteoff", ({ detail: d }) => noteOff(d.note));
midi.addEventListener("connection", () => { drawChip(); if (monitor) monitor(); });
for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, () => sound.unlock(), { capture: true });

/* ---------- connection wording ---------- */
function connectionText() {
  const ua = navigator.userAgent;
  const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  switch (midi.status) {
    case "connected": return { short: midi.devices.join(", "), long: "Connected. Play a key to see it below." };
    case "no-device": return { short: "No keyboard", long: "MIDI is allowed. Plug in your keyboard and it will connect by itself. If it's already plugged in, close other music apps, which can hold on to it on Windows." };
    case "connecting": return { short: "Connecting…", long: "Choose Allow if the browser asks." };
    case "denied": return { short: "MIDI is blocked", long: "This browser is blocking MIDI for this page. Open the site settings beside the address, allow MIDI devices, then reload." };
    case "insecure": return { short: "MIDI unavailable", long: "Browsers only allow MIDI on https:// pages or on localhost. Open the app at one of those addresses." };
    case "unsupported": return { short: "On-screen keys", long: apple ? "Browsers on iPhone and iPad can't use MIDI. Use the on-screen keys here, or an Android phone or a computer for your keyboard." : "This browser can't use MIDI. Use Chrome, Edge or Firefox on a computer, or Chrome on Android." };
    case "error": return { short: "Couldn't connect", long: midi.error };
    default: return { short: "Connect", long: "Connect a MIDI keyboard, or use the on-screen keys." };
  }
}
const canConnect = () => ["prompt", "error", "connecting"].includes(midi.status);
function drawChip() {
  chip.textContent = connectionText().short;
  chip.className = "chip " + midi.status;
  chip.setAttribute("aria-label", "MIDI keyboard: " + chip.textContent);
  document.body.classList.toggle("has-midi", midi.status === "connected");
}
chip.addEventListener("click", () => { if (canConnect()) midi.connect(); else location.hash = "#/settings"; });

/* ---------- screens ---------- */
const unlocked = (i) => i === 0 || !!store.step(unit.steps[i - 1].id).check;

function home() {
  const due = store.data.review[unit.id];
  const passed = unit.steps.filter((s) => store.step(s.id).check).length;
  // The first unfinished part is the one obvious thing to do next.
  let upNext = null;
  unit.steps.forEach((s, i) => { if (!upNext && unlocked(i)) for (const [p] of PARTS) if (!store.step(s.id)[p] && !store.step(s.id).check) { upNext = `${s.id}/${p}`; break; } });
  return el("div", { class: "home" },
    el("h1", { tabindex: "-1" }, unit.title),
    el("p", { class: "lede" }, unit.summary, passed ? ` ${passed} of ${unit.steps.length} steps passed.` : ""),
    due && due.due <= Date.now() && el("a", { class: "due", href: "#/review" }, el("strong", {}, "Review is ready"), " Ten notes, about a minute."),
    el("ol", { class: "steps" }, ...unit.steps.map((s, i) => {
      const open = unlocked(i), state = store.step(s.id);
      return el("li", { class: "step" + (open ? "" : " locked") + (state.check ? " passed" : "") },
        el("div", { class: "step-head" }, el("h2", {}, s.title), el("span", { class: "step-notes" }, state.check ? "Passed" : open ? s.new.map((n) => n[0]).join(" ") : "Pass the step above first")),
        open && el("div", { class: "parts" }, ...PARTS.map(([p, name]) =>
          el("a", { href: `#/${s.id}/${p}`, class: "part" + (state[p] ? " done" : "") + (upNext === `${s.id}/${p}` ? " next" : "") }, name, state[p] && el("span", { class: "tick", role: "img", "aria-label": "done" }, "✓")))));
    })),
    el("p", { class: "note" }, "Already read music? Go straight to a check. Passing it opens the next step."));
}

function report() {
  return JSON.stringify({
    browser: navigator.userAgent, screen: `${innerWidth}x${innerHeight}`, midi: midi.status, devices: midi.devices, error: midi.error,
    recentPresses: recent, settings: store.data.settings, steps: store.data.steps, notes: store.data.notes, activity: store.data.log,
  }, null, 1);
}

function settings() {
  const status = el("p", { class: "prose", role: "status" });
  const devices = el("ul", { class: "devices" });
  const presses = el("ol", { class: "presses" });
  const connect = el("button", { type: "button", class: "primary", onclick: () => midi.connect() }, "Connect keyboard");
  const toggle = (key, text, detail, onchange) => {
    const box = el("input", { type: "checkbox", checked: store.data.settings[key], onchange: () => { store.data.settings[key] = box.checked; store.save(); if (onchange) onchange(box.checked); } });
    return el("label", { class: "toggle" }, box, el("span", {}, el("strong", {}, text), el("small", {}, detail)));
  };
  monitor = () => {
    status.textContent = connectionText().long;
    connect.hidden = !canConnect();
    devices.replaceChildren(...midi.devices.map((name) => {
      const known = keyboards.find((k) => k.nameMatch && new RegExp(k.nameMatch, "i").test(name));
      const range = known && known.low !== null ? `, normally ${midiName(known.low)} to ${midiName(known.high)}` : "";
      return el("li", {}, el("strong", {}, name), known ? ` ${known.brand} ${known.model}, ${known.keys} keys${range}` : "");
    }));
    presses.replaceChildren(...recent.map((r) => el("li", {}, el("b", {}, pretty(r.note)), ` MIDI ${r.midi}, velocity ${r.velocity}`)));
  };
  const copied = el("span", { class: "copied", role: "status" });
  const text = el("textarea", { readonly: true, hidden: true, rows: "8", "aria-label": "Playtest report" });
  const copy = async () => {
    try { await navigator.clipboard.writeText(report()); copied.textContent = "Copied."; }
    catch { text.value = report(); text.hidden = false; text.select(); copied.textContent = "Copy the text below."; }
  };
  const reset = () => { if (confirm("Erase all progress in this browser? This can't be undone.")) { store.resetProgress(); location.hash = "#/"; } };
  const root = el("div", { class: "settings" },
    el("h1", { tabindex: "-1" }, "Settings"),
    el("section", {}, el("h2", {}, "Keyboard"), status, devices, connect, presses),
    el("section", {}, el("h2", {}, "Playing"),
      toggle("sound", "Play sound", "Turn this off if your keyboard has its own speaker.", (on) => { sound.enabled = on; }),
      toggle("anyOctave", "Any octave", "Accept the right letter anywhere. Useful on a 25-key keyboard.")),
    el("section", {}, el("h2", {}, "Playtest report"),
      el("p", { class: "prose" }, "Copies your scores, answer times and connection details from this browser. Nothing is sent anywhere."),
      el("div", { class: "actions start" }, el("button", { type: "button", class: "quiet", onclick: copy }, "Copy report"), el("button", { type: "button", class: "quiet danger", onclick: reset }, "Reset progress"), copied), text));
  monitor();
  return root;
}

function route() {
  if (activity && activity.cleanup) activity.cleanup();
  if (keyboard) keyboard.destroy();
  for (const n of [...sound.voices.keys()]) sound.off(n);
  activity = keyboard = monitor = null;
  dock.replaceChildren();
  const [a, part] = location.hash.replace(/^#\/?/, "").split("/");
  const step = unit.steps.find((s) => s.id === a);
  document.body.classList.toggle("playing", !!step || a === "review");
  if (a === "settings") main.replaceChildren(settings());
  else if (a === "review" || (step && PARTS.some(([p]) => p === part) && unlocked(unit.steps.indexOf(step)))) {
    keyboard = createKeyboard({ ...(step || unit).keyboard, onDown: (n) => noteOn(n, 80), onUp: noteOff });
    dock.append(keyboard.root);
    const ctx = {
      unit, store, sound, keyboard,
      home: () => { location.hash = "#/"; },
      go(p, id = a) { const h = `#/${id}/${p}`; if (location.hash === h) route(); else location.hash = h; },
    };
    activity = step ? activities[part](ctx, step) : activities.review(ctx);
    const crumbs = el("nav", { class: "crumbs", "aria-label": "Step" }, el("a", { href: "#/" }, "Steps"),
      step && el("span", { class: "where" }, step.title), step && el("span", { class: "tabs" }, ...PARTS.map(([p, name]) => el("a", { href: `#/${step.id}/${p}`, "aria-current": p === part ? "page" : false }, name))));
    main.replaceChildren(crumbs, activity.root);
  } else { document.body.classList.remove("playing"); main.replaceChildren(home()); }
  window.scrollTo(0, 0);
  main.scrollTop = 0;
  const h = main.querySelector("h1, h2");
  if (h && started) h.focus({ preventScroll: true });
  started = true;
}
let started = false;

/* ---------- start ---------- */
drawChip();
midi.start();
try {
  const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.json(); };
  unit = prepareUnit(await get("curriculum/treble-staff.json"));
  get("data/keyboards.json").then((k) => { keyboards = k; if (monitor) monitor(); }).catch(() => {});
  window.addEventListener("hashchange", route);
  route();
} catch (e) {
  main.replaceChildren(el("p", { class: "prose" }, "The lessons didn't load. Check your connection and reload. (" + e.message + ")"));
}
