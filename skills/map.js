import { SUBJECTS, next, met, pathTo } from "./path.js";
import { el, svg } from "../ui/dom.js";

const get = (n) => fetch(n + ".json").then((r) => r.json());
const skills = (await Promise.all(SUBJECTS.map(get))).flatMap((x) => x.skills), { activities } = await get("activities");
const byId = new Map(skills.map((s) => [s.id, s]));
const subject = (s) => s.id.split(".")[0];
const map = document.getElementById("map"), panel = document.getElementById("panel"), KEY = "skill-map.try";
let known = new Set(), picked = null;
try { known = new Set((JSON.parse(localStorage.getItem(KEY)) || []).filter((id) => byId.has(id))); } catch { /* start empty */ }

/* ---------- place every skill: age down the page, one lane per subject ---------- */
const W = 112, H = 42, ROW = 92, GUTTER = 62, GAP = 8, TOP = 86;
const sub = (s) => Math.max(0, ...s.needs.map((id) => byId.get(id)).filter((n) => n.about === s.about).map((n) => sub(n) + 1)); // needs another skill of the same age
const rowKey = (s) => s.about + sub(s) / 100;
const rows = [...new Set(skills.map(rowKey))].sort((a, b) => a - b);
let left = GUTTER;
const lanes = SUBJECTS.map((name) => {
  const mine = skills.filter((s) => subject(s) === name);
  const most = Math.max(...rows.map((r) => mine.filter((s) => rowKey(s) === r).length));
  const slots = most > 2 ? most + 1 : most; // a busy subject gets a spare column for lines to pass
  const lane = { name, left, slots, width: slots * (W + GAP) + GAP };
  left += lane.width + 10;
  return lane;
});
const at = new Map();
const rowOf = (s) => rows.indexOf(rowKey(s));
const children = (id) => skills.filter((s) => s.needs.includes(id));
rows.forEach((r, i) => lanes.forEach((lane) => {
  const free = Array.from({ length: lane.slots }, (_, k) => lane.left + GAP + W / 2 + k * (W + GAP));
  const parents = (s) => s.needs.map((id) => at.get(id)).filter(Boolean);
  const cost = (s, x) => {
    const xs = parents(s).map((p) => p.x);
    // Sit under what a skill grows from, but never on a line running past to something else:
    // that would look like a link that isn't there.
    const inTheWay = [...at].some(([id, p]) => Math.abs(p.x - x) < 1 && p.row < i && children(id).some((c) => c !== s && rowOf(c) > i))
      || parents(s).some((p) => Math.abs(p.x - x) < 1 && [...at.values()].some((q) => Math.abs(q.x - x) < 1 && q.row > p.row && q.row < i));
    return (xs.length ? Math.abs(x - xs.reduce((a, b) => a + b) / xs.length) : 0) + (inTheWay ? 2000 : 0);
  };
  const todo = skills.filter((s) => subject(s) === lane.name && rowOf(s) === i);
  while (todo.length) {
    const best = todo.flatMap((s) => free.map((x) => ({ s, x, c: cost(s, x) - parents(s).length }))).reduce((a, b) => (b.c < a.c ? b : a));
    at.set(best.s.id, { x: best.x, y: TOP + i * ROW, row: i });
    free.splice(free.indexOf(best.x), 1);
    todo.splice(todo.indexOf(best.s), 1);
  }
}));
const width = left, height = TOP + rows.length * ROW - 20;
map.style.cssText = `width:${width}px;height:${height}px`;

const curve = (a, b) => {
  if (Math.abs(a.y - b.y) < ROW / 2) { const d = Math.sign(b.x - a.x) || 1; return `M${a.x + d * W / 2} ${a.y}L${b.x - d * W / 2} ${b.y}`; }
  const d = b.y > a.y ? 1 : -1, y1 = a.y + d * H / 2, y2 = b.y - d * H / 2, bend = Math.min(70, Math.abs(y2 - y1) * 0.55);
  return `M${a.x} ${y1}C${a.x} ${y1 + d * bend} ${b.x} ${y2 - d * bend} ${b.x} ${y2}`;
};
const edges = skills.flatMap((s) => [...s.needs.map((id) => ({ from: id, to: s.id })), ...(s.helps || []).map((id) => ({ from: s.id, to: id, help: true }))]);
for (const e of edges) e.node = svg("path", { d: curve(at.get(e.from), at.get(e.to)), class: e.help ? "help" : "" });
const nodes = new Map(skills.map((s) => { const p = at.get(s.id); return [s.id, el("button", { type: "button", style: `left:${p.x}px;top:${p.y}px;width:${W}px;min-height:${H}px`, onclick: () => pick(s.id) }, s.name)]; }));
map.append(
  ...lanes.map((l) => el("div", { class: "lane", style: `left:${l.left}px;width:${l.width}px` }, el("h2", {}, l.name))),
  svg("svg", { width, height }, ...edges.map((e) => e.node)),
  ...rows.filter((r) => Number.isInteger(r * 2)).map((r) => el("div", { class: "age", style: `top:${TOP + rows.indexOf(r) * ROW}px` }, r % 1 ? `${Math.floor(r)}½` : `${r}`)),
  ...nodes.values());

/* ---------- state ---------- */
const stateOf = (s) => (known.has(s.id) ? "known" : met(s, known) ? "ready" : "later");
const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...known])); } catch { /* not kept */ } };
function pick(id, scroll = false) {
  picked = picked === id && !scroll ? null : id;
  draw();
  if (picked && (scroll || innerWidth <= 800)) nodes.get(id).scrollIntoView({ block: "center", inline: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
function mark(ids, yes) { ids.forEach((id) => (yes ? known.add(id) : known.delete(id))); save(); draw(); }

function draw() {
  const back = new Set(picked ? pathTo(skills, picked).map((s) => s.id) : []);
  const lit = new Set(back);
  for (const e of edges) {
    const on = !!picked && (e.help ? e.from === picked || e.to === picked : (back.has(e.from) && back.has(e.to)) || e.from === picked);
    e.node.classList.toggle("lit", on);
    if (on) { lit.add(e.from); lit.add(e.to); }
  }
  map.classList.toggle("picking", !!picked);
  for (const s of skills) {
    const n = nodes.get(s.id), state = stateOf(s);
    n.className = `node ${state}${lit.has(s.id) ? " lit" : ""}${s.id === picked ? " picked" : ""}`;
    n.setAttribute("aria-label", `${s.name}, ${{ known: "can do", ready: "ready now", later: "later" }[state]}`);
    n.setAttribute("aria-pressed", s.id === picked);
  }
  panel.replaceChildren(...(picked ? detail(byId.get(picked)) : overview()).filter(Boolean));
  panel.scrollTop = 0;
}
const link = (s) => el("button", { type: "button", class: "link", onclick: () => pick(s.id, true) }, s.name);
const list = (title, items, tag = "ul") => items.length ? el("div", {}, el("h3", {}, title), el(tag, {}, ...items.map((s) => el("li", {}, link(s))))) : null;

function overview() {
  const ready = next(skills, known);
  return [
    el("h2", {}, known.size ? `${known.size} of ${skills.length} skills` : "Tap any skill"),
    el("p", { class: "dim" }, known.size ? "Tap a skill to see the path to it." : "See what it takes to get there. Mark what a child can already do and the map updates. Ages are rough, not deadlines."),
    list("Ready now", ready),
    known.size ? el("div", { class: "row" }, el("button", { type: "button", class: "quiet", onclick: () => { if (confirm("Clear everything marked as can do?")) mark([...known], false); } }, "Start over")) : null,
  ];
}
function detail(s) {
  const state = stateOf(s), todo = pathTo(skills, s.id, known).filter((x) => x !== s);
  const mine = activities.filter((a) => a.skill === s.id), together = mine.find((a) => a.kind === "together"), app = mine.find((a) => a.kind === "app");
  const opens = skills.filter((x) => x.needs.includes(s.id)), helps = (s.helps || []).map((id) => byId.get(id)), helpedBy = skills.filter((x) => x.helps?.includes(s.id));
  return [
    el("p", { class: "dim" }, `From about age ${s.about}`),
    el("h2", {}, s.can),
    el("div", { class: "row" },
      state === "known" ? el("button", { type: "button", class: "quiet", onclick: () => mark([s.id], false) }, "Not yet, actually")
        : el("button", { type: "button", class: "main", onclick: () => mark([...todo.map((x) => x.id), s.id], true) }, todo.length ? `Can do this and the ${todo.length} before it` : "They can do this"),
      el("button", { type: "button", class: "quiet", onclick: () => pick(s.id) }, "Close")),
    list(`${todo.length} ${todo.length === 1 ? "step" : "steps"} to get here`, todo, "ol"),
    el("h3", {}, "Try it together"), el("p", {}, together.do), el("p", { class: "dim" }, `Look for: ${together.look_for}`),
    app ? el("p", { class: "dim" }, app.ready ? "Also in the music app." : `Also in the music app, not ready yet: ${app.todo[0].toLowerCase() + app.todo.slice(1)}`) : null,
    list("Leads to", opens), list("Makes easier", helps), list("Made easier by", helpedBy),
  ];
}
const helps = document.getElementById("helps");
helps.onchange = () => map.classList.toggle("helps", helps.checked);
addEventListener("keydown", (e) => { if (e.key === "Escape" && picked) pick(picked); });
draw();
