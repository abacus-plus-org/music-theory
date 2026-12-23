// Development panel: change behavior live and flip between two setups while playing.
// Nothing else in the app knows this exists.
//   ` opens and closes it    A / B switch setups    N next question
import { el } from "../ui/dom.js";
import { SCHEMA, DEFAULTS, options, setOptions } from "../ui/options.js";
import { byId } from "../exercises/index.js";

const KEY = "music-exercise.dev";
let state = { open: false, slot: "A", A: { ...DEFAULTS }, B: { ...DEFAULTS } };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) state = { ...state, ...s, A: { ...DEFAULTS, ...s.A }, B: { ...DEFAULTS, ...s.B } }; } catch { /* start fresh */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* not kept */ } };
const player = () => document.querySelector("music-exercise");

document.head.append(el("link", { rel: "stylesheet", href: new URL("panel.css", import.meta.url).href }));
const slots = ["A", "B"].map((s) => el("button", { type: "button", onclick: () => use(s) }, s));
const level = el("select", { "aria-label": "Level", onchange: () => { player().chooseLevel(level.value); level.blur(); } });
const readout = el("pre", {});
const copied = el("span", { role: "status" });
const controls = SCHEMA.map((o) => {
  const set = (v) => { state[state.slot][o.id] = v; apply(); };
  if (o.choices) {
    const input = el("select", { onchange: () => { set(input.value); input.blur(); } }, ...Object.entries(o.choices).map(([v, t]) => el("option", { value: v }, t)));
    return { o, node: el("label", {}, o.label, input), show: (v) => { input.value = v; } };
  }
  if (typeof o.value === "boolean") {
    const input = el("input", { type: "checkbox", onchange: () => { set(input.checked); input.blur(); } });
    return { o, node: el("label", { class: "check" }, input, o.label), show: (v) => { input.checked = v; } };
  }
  const input = el("input", { type: "range", min: o.min, max: o.max, step: o.step, oninput: () => set(Number(input.value)), onchange: () => input.blur() }), out = el("output", {});
  return { o, node: el("label", {}, el("span", { class: "row" }, o.label, out), input), show: (v) => { input.value = v; out.textContent = v + o.unit; } };
});
const tab = el("button", { type: "button", class: "dev-tab", title: "Developer options (`)", onclick: () => toggle() });
const panel = el("aside", { class: "dev-panel", "aria-label": "Developer options" },
  el("div", { class: "row slots" }, ...slots, el("button", { type: "button", onclick: copyAcross }, "Copy to other"), el("button", { type: "button", onclick: () => { state[state.slot] = { ...DEFAULTS }; apply(); } }, "Defaults")),
  el("label", {}, "Level", level),
  el("button", { type: "button", onclick: () => player().next() }, "Next question (N)"),
  ...controls.map((c) => c.node),
  el("div", { class: "row" }, el("button", { type: "button", onclick: copy }, "Copy these settings"), copied),
  readout);
document.body.append(tab, panel);

function use(slot) { state.slot = slot; apply(); }
function copyAcross() { state[state.slot === "A" ? "B" : "A"] = { ...state[state.slot] }; apply(); }
function toggle() { state.open = !state.open; apply(); }
async function copy() {
  const changed = Object.fromEntries(Object.entries(options).filter(([k, v]) => v !== DEFAULTS[k]));
  const text = JSON.stringify(changed);
  try { await navigator.clipboard.writeText(text); copied.textContent = "Copied"; } catch { copied.textContent = text; }
}
function apply() {
  setOptions(state[state.slot]);
  controls.forEach((c) => { c.show(options[c.o.id]); c.node.classList.toggle("differs", state.A[c.o.id] !== state.B[c.o.id]); });
  slots.forEach((b) => b.setAttribute("aria-pressed", b.textContent === state.slot));
  document.body.classList.toggle("dev-open", state.open);
  panel.inert = !state.open;
  tab.textContent = state.open ? "Close" : `Dev ${state.slot}`;
  copied.textContent = "";
  save();
}

let lastAnswer = null;
function draw() {
  const p = player();
  if (!p || !p.exercise) return;
  const { levels } = byId(p.exercise.id), { auto, level: now, answered, right, items } = p.progress;
  level.replaceChildren(el("option", { value: "auto" }, `Automatic (now ${now + 1})`), ...levels.map((l, i) => el("option", { value: i }, `${i + 1}. ${l.label}`)));
  level.value = auto ? "auto" : String(now);
  const weak = Object.entries(items).filter(([, i]) => i.streak < 2).sort((a, b) => a[1].right / a[1].asked - b[1].right / b[1].asked).slice(0, 5).map(([k, i]) => `${k} ${i.right}/${i.asked}`);
  readout.textContent = [`keyboard   ${p.midi.devices.join(", ") || p.midi.status}`, `last       ${lastAnswer ? `${(lastAnswer.ms / 1000).toFixed(2)} s, ${lastAnswer.firstTry ? "first try" : "missed"}` : "-"}`, `this visit ${p.session.right}/${p.session.asked}`, `all time   ${right}/${answered}`, `weak       ${weak.join(", ") || "-"}`].join("\n");
}
addEventListener("answer", (e) => { lastAnswer = e.detail; draw(); });
addEventListener("question", draw);
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("select, textarea")) return;
  const k = e.key.toLowerCase();
  if (k === "`") toggle(); else if (k === "a" || k === "b") use(k.toUpperCase()); else if (k === "n") player().next(); else return;
  e.preventDefault();
});
apply();
draw();
