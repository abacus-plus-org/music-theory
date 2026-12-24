import { SUBJECTS, next, pathTo, buildsOn, longestRun, scope } from "./path.js";
import { horizon } from "./horizon.js";
import { layered } from "./layout.js";
import { el, svg } from "../ui/dom.js";

const get = (n) => fetch(n + ".json").then((r) => r.json());
const files = await Promise.all(SUBJECTS.map(get)), { activities } = await get("activities");
const everything = files.flatMap((f) => f.skills.map((s) => ({ ...s, subject: f.subject })));
const full = new Map(everything.map((s) => [s.id, s]));
let skills, byId, runs, weight; // what's showing now, set by choose()
const $ = (id) => document.getElementById(id);
const map = $("map"), panel = $("panel"), scroll = $("scroll"), KEY = "skill-map.try";
let known = new Set(), picked = null, mode = "needs", view = "child", place = { x: 0, y: 0 };
try { known = new Set((JSON.parse(localStorage.getItem(KEY)) || []).filter((id) => full.has(id))); } catch { /* start empty */ }
let active = new Set(SUBJECTS);
// Remember what was hidden, not what was shown, so a new subject always appears.
try { const off = JSON.parse(localStorage.getItem(KEY + ".hidden")) || [], on = SUBJECTS.filter((n) => !off.includes(n)); if (on.length) active = new Set(on); } catch { /* show all */ }

const bandOf = (s) => runs.get(s.id).length - 1; // how many steps in, never how old
const edgesAmong = (list) => { const ids = new Set(list.map((s) => s.id)); return list.flatMap((s) => s.needs.filter((n) => ids.has(n)).map((n) => [n, s.id])); };
const isVia = (a, b) => byId.get(b).via.includes(a);
const names = (list) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);
function choose(subjects) {
  active = subjects;
  skills = scope(everything, active);
  byId = new Map(skills.map((s) => [s.id, s]));
  runs = new Map();
  skills.forEach((s) => longestRun(skills, s.id, runs));
  weight = new Map(skills.map((s) => [s.id, buildsOn(skills, s.id).length]));
  $("names").replaceChildren(...skills.map((s) => el("option", { value: s.name })));
  try { localStorage.setItem(KEY + ".hidden", JSON.stringify(SUBJECTS.filter((n) => !active.has(n)))); } catch { /* not kept */ }
}
function toggle(name) {
  const now = new Set(active);
  now.has(name) ? now.delete(name) : now.add(name);
  if (!now.size) return; // something has to show
  choose(now);
  if (picked && !byId.has(picked)) open(null); else { draw(); if (picked) center(); }
  panel.querySelector(`[data-subject=${name}]`)?.focus({ preventScroll: true });
}
const LABEL = { world: "real world" };
const label = (n) => LABEL[n] || n;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

const node = (s, x, y, w, h, extra = "") => el("button", {
  type: "button", class: `node ${s.subject} ${known.has(s.id) ? "known" : ""} ${s.body ? "body" : ""} ${extra}`, "data-id": s.id, title: s.can,
  "aria-label": `${s.name}, ${s.subject}${s.body ? ", depends on the body" : ""}${known.has(s.id) ? ", can do" : ""}`,
  style: `left:${x}px;top:${y}px;width:${w}px;height:${h}px`, onclick: () => open(s.id),
}, s.name);

/* ---------- everything: grades down the page, a lane for each subject ---------- */
function drawAll() {
  const W = 88, H = 46, SX = 92, SY = 56, HEAD = 40;
  const slots = { think: 1, reading: 3, writing: 2, math: 4, science: 3, music: 3, world: 2 };
  const lanes = {}, at = new Map(), bands = [];
  let left = 8;
  const shown = SUBJECTS.filter((n) => active.has(n));
  for (const name of shown) { lanes[name] = { left, width: slots[name] * SX }; left += slots[name] * SX + 10; }
  let top = HEAD;
  const rows = Math.max(...skills.map(bandOf)) + 1;
  for (let b = 0; b < rows; b++) {
    const mine = skills.filter((s) => bandOf(s) === b), full = new Map();
    let deepest = 0;
    if (!b) bands.push(["Can start any time", top]);
    // Whatever a skill needs is always drawn above it.
    for (const s of [...mine].sort((a, c) => weight.get(c.id) - weight.get(a.id))) {
      let row = Math.max(0, ...s.needs.map((n) => at.get(n)).filter((p) => p && p.band === b).map((p) => p.row + 1));
      const key = () => `${s.subject} ${row}`;
      while ((full.get(key()) || []).length >= slots[s.subject]) row++;
      const used = full.get(key()) || [], lane = lanes[s.subject];
      const xs = s.needs.map((n) => at.get(n)?.x).filter(Boolean), want = xs.length ? xs.reduce((a, c) => a + c) / xs.length : 0;
      const slot = Array.from({ length: slots[s.subject] }, (_, k) => k).filter((k) => !used.includes(k)).reduce((a, k) => (Math.abs(lane.left + SX * (k + 0.5) - want) < Math.abs(lane.left + SX * (a + 0.5) - want) ? k : a));
      full.set(key(), [...used, slot]);
      deepest = Math.max(deepest, row);
      at.set(s.id, { x: lane.left + SX * (slot + 0.5), y: top + (b ? 14 : 32) + H / 2 + row * SY, band: b, row });
    }
    top += (b ? 14 : 32) + (deepest + 1) * SY + 6;
  }
  const lines = edgesAmong(skills).map(([a, b]) => { const p = at.get(a), q = at.get(b), y1 = p.y + H / 2, y2 = q.y - H / 2, d = Math.max(14, (y2 - y1) * 0.5); return { a, b, path: svg("path", { class: isVia(a, b) ? "via" : "", d: `M${p.x} ${y1}C${p.x} ${y1 + d} ${q.x} ${y2 - d} ${q.x} ${y2}` }) }; });
  map.className = "over";
  map.style.cssText = `width:${left}px;height:${top + 10}px;zoom:${innerWidth > 800 ? Math.max(0.85, Math.min(1.15, (scroll.clientWidth - 4) / left)) : 1}`;
  map.replaceChildren(...bands.map(([label, y]) => el("div", { class: "band", style: `top:${y}px` }, label)),
    svg("svg", { width: left, height: top }, ...lines.map((l) => l.path)),
    ...shown.map((n) => el("div", { class: "lane", style: `left:${lanes[n].left}px;width:${lanes[n].width}px` }, el("h2", {}, label(n)))),
    ...skills.map((s) => { const p = at.get(s.id); return node(s, p.x, p.y, W, H); }));
  preview(lines);
}

// Pointing at a skill previews its whole chain.
function preview(lines) {
  const show = (id) => {
    const up = id && new Set(pathTo(skills, id).map((s) => s.id)), down = id && new Set([id, ...buildsOn(skills, id).map((s) => s.id)]);
    for (const l of lines) l.path.setAttribute("class", `${isVia(l.a, l.b) ? "via" : ""} ${l.quiet ? "quiet" : ""} ${id && ((up.has(l.a) && up.has(l.b)) || (down.has(l.a) && down.has(l.b))) ? "lit" : ""}`);
    for (const n of map.querySelectorAll(".node")) n.classList.toggle("faint", !!id && !up.has(n.dataset.id) && !down.has(n.dataset.id));
  };
  map.onpointerover = (e) => { if (e.pointerType === "mouse") show(e.target.closest(".node")?.dataset.id); };
  map.onfocusin = (e) => { if (e.target.matches(":focus-visible")) show(e.target.dataset.id); };
  map.onpointerleave = map.onfocusout = () => show(null);
  show(null);
}

/* ---------- the child in the middle ---------- */
function drawChild() {
  const g = horizon(skills, known, { w: 96, h: 38 }), at = new Map(g.items.map((p) => [p.id, p])), { x, y } = g.center;
  const oval = (o, cls) => svg("ellipse", { cx: x, cy: y, rx: o.rx, ry: o.ry, class: cls });
  const lines = edgesAmong(skills).filter(([a]) => !known.has(a)).map(([a, b]) => { // what's already known needs no line
    const p = at.get(a), q = at.get(b), mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2; // bend a little toward the middle
    return { a, b, quiet: !(p.kind === "ready" && q.kind === "next") || Math.hypot((mx - x) / g.core.rx, (my - y) / g.core.ry) < 1.35, path: svg("path", { d: `M${p.x} ${p.y}Q${mx + (x - mx) * 0.12} ${my + (y - my) * 0.12} ${q.x} ${q.y}` }) };
  });
  map.className = "child";
  const fit = Math.max(innerWidth > 800 ? 0.75 : 0.7, Math.min(1.1, (scroll.clientWidth - 4) / g.width, (scroll.clientHeight - 4) / g.height));
  map.style.cssText = `width:${g.width}px;height:${g.height}px;zoom:${fit}`;
  map.replaceChildren(svg("svg", { width: g.width, height: g.height }, oval(g.reach, "reach"), oval(g.core, "core"), ...lines.map((l) => l.path)),
    el("div", { class: "me", style: `left:${x}px;top:${y}px` }, el("strong", {}, String(known.size ? skills.filter((s) => known.has(s.id)).length : 0)), "can do"),
    ...g.items.map((p) => node(byId.get(p.id), p.x, p.y, p.w, p.h, p.kind)));
  preview(lines);
  if (!place.x && !place.y) { place = { x: (g.width * fit - scroll.clientWidth) / 2, y: (g.height * fit - scroll.clientHeight) / 2 }; }
}

/* ---------- one chain ---------- */
const mainRun = () => {
  if (mode === "needs") return runs.get(picked).map((s) => s.id);
  const after = buildsOn(skills, picked), memo = new Map();
  const far = (id) => { if (!memo.has(id)) memo.set(id, [id, ...after.filter((s) => s.needs.includes(id)).map((s) => far(s.id)).reduce((a, b) => (b.length > a.length ? b : a), [])]); return memo.get(id); };
  return far(picked);
};
function drawChain() {
  const list = mode === "needs" ? pathTo(skills, picked) : [byId.get(picked), ...buildsOn(skills, picked)];
  const edges = edgesAmong(list), W = 112, H = 46;
  const g = layered(list.map((s) => s.id), edges, { from: mode === "needs" ? "end" : "start", nodeWidth: W, height: H, rowGap: 82 });
  const run = mainRun(), step = new Set(run.slice(1).map((id, i) => `${run[i]}>${id}`));
  map.onpointerover = map.onfocusin = map.onpointerleave = map.onfocusout = null;
  map.className = "";
  const fit = Math.max(0.66, Math.min(1, (scroll.clientWidth - 8) / g.width));
  map.style.cssText = `width:${g.width}px;height:${g.height}px;zoom:${fit}`;
  const lines = g.lines.map(({ from, to, d }) => svg("path", { d, class: `${isVia(from, to) ? "via " : ""}${step.has(`${from}>${to}`) ? "run" : ""}` })).sort((a, b) => a.classList.contains("run") - b.classList.contains("run"));
  map.replaceChildren(svg("svg", { width: g.width, height: g.height }, ...lines),
    ...list.map((s) => { const p = g.at.get(s.id); return node(s, p.x, p.y, W, H, s.id === picked ? "picked" : ""); }));
}

/* ---------- words ---------- */
const link = (s, note) => el("li", {}, el("button", { type: "button", class: "link", onclick: () => open(s.id) }, s.name), note ? el("span", { class: "dim" }, ` ${note}`) : null);
const key = () => el("div", { class: "key", role: "group", "aria-label": "Subjects to show" }, ...SUBJECTS.map((n) => el("button", { type: "button", class: active.has(n) ? n : "off", "data-subject": n, "aria-pressed": String(active.has(n)), onclick: () => toggle(n) }, label(n))));
function wordsAll() {
  const heavy = [...skills].sort((a, b) => weight.get(b.id) - weight.get(a.id)).slice(0, 8);
  const long = SUBJECTS.filter((n) => active.has(n) && (n !== "think" || active.size === 1)).map((n) => skills.filter((s) => s.subject === n).reduce((a, b) => (runs.get(b.id).length > runs.get(a.id).length ? b : a))).sort((a, b) => runs.get(b.id).length - runs.get(a.id).length);
  return [key(), el("h2", {}, "Tap a skill to see its chain"),
    el("p", { class: "dim" }, active.size < SUBJECTS.length ? `${skills.length} of ${everything.length} skills showing.${skills.some((s) => s.via.length) ? " Dotted lines pass through a hidden subject." : ""}` : `${skills.length} skills. Tap a subject above to hide it.`),
    el("p", { class: "dim" }, view === "child" ? "The middle is what a child can do. The white ring is what they're ready for. Farther out means more to learn first. The real subjects around the edge are where it can lead. " : "Lines run down from what comes first. ", el("span", { class: "body sample" }, "Outlined"), " skills also depend on the body."),
    known.size || view === "child" ? el("h3", {}, "Ready now, most useful first") : null, known.size || view === "child" ? el("ul", {}, ...next(skills, known).slice(0, 8).map((s) => link(s))) : null,
    ...(active.has("world") && view === "all" ? [el("h3", {}, "Or pick where to end up"), el("div", { class: "key" }, ...skills.filter((s) => s.subject === "world").sort((a, b) => a.name.localeCompare(b.name)).map((s) => el("button", { type: "button", class: "world goal", onclick: () => open(s.id) }, s.name)))] : []),
    el("h3", {}, "The longest chains end at"), el("ul", {}, ...long.map((s) => link(s, `${runs.get(s.id).length} in a row`))),
    el("h3", {}, "Most rests on"), el("ul", {}, ...heavy.map((s) => link(s, `${weight.get(s.id)} later skills`))),
    known.size ? el("button", { type: "button", class: "act", onclick: () => { if (confirm("Clear everything marked as can do?")) mark([...known], false); } }, `Clear ${known.size} marked`) : null];
}
function wordsChain() {
  const s = byId.get(picked), before = pathTo(skills, picked).filter((x) => x !== s), after = buildsOn(skills, picked), run = mainRun();
  const leads = buildsOn(everything, picked).filter((x) => x.subject === "world").sort((a, b) => pathTo(everything, a.id).length - pathTo(everything, b.id).length);
  const others = [...new Set((mode === "needs" ? before : after).map((x) => x.subject))].filter((x) => x !== s.subject);
  const count = mode === "needs" ? before.length : after.length;
  const todo = before.filter((x) => !known.has(x.id)), acts = activities.filter((a) => a.skill === picked), together = acts.find((a) => a.kind === "together"), app = acts.find((a) => a.kind === "app" && a.ready);
  const skipped = [...new Set((mode === "needs" ? [...before, s] : after).flatMap((x) => x.hidden))].map((id) => full.get(id));
  return [key(), el("h2", {}, s.can),
    el("p", {}, count ? (mode === "needs" ? `${plural(count, "skill")} come${count === 1 ? "s" : ""} first.` : `${plural(count, "later skill")} rest${count === 1 ? "s" : ""} on this.`) + ` The thick line is the longest run: ${run.length} in a row.` + (others.length ? ` It draws in ${names(others.map(label))}.` : "") : mode === "needs" ? "Nothing on the map has to come first." : "Nothing on the map builds on this yet."),
    el("p", { class: "dim" }, `${label(s.subject)[0].toUpperCase() + label(s.subject).slice(1)}${s.standard ? `. Lines up with ${s.standard}` : ""}`),
    s.why ? el("p", {}, `${s.why} `, el("a", { href: s.link, target: "_blank", rel: "noopener" }, "Read about it")) : null,
    s.body ? el("p", { class: "gate" }, el("strong", {}, "Depends on the body. "), `${s.body}. That takes growth as well as practice, so check the child, not their age.`) : null,
    ...[...new Set(skipped.map((x) => x.subject))].map((n) => {
      const all = skipped.filter((x) => x.subject === n), near = all.filter((x) => (mode === "needs" ? [...before, s] : after).some((y) => full.get(y.id).needs.includes(x.id)));
      const main = near.length ? near : all.slice(0, 1), rest = all.length - main.length;
      return el("p", {}, `${mode === "needs" ? "Also needs" : "Later skills also need"} ${label(n)}: ${names(main.map((x) => x.name))}${rest ? `, and ${rest} before ${main.length > 1 ? "those" : "that"}` : ""}. `, el("button", { type: "button", class: "link", onclick: () => toggle(n) }, `Show ${label(n)}`));
    }),
    known.has(picked) ? el("button", { type: "button", class: "act", onclick: () => mark([picked], false) }, "Not yet, actually")
      : el("button", { type: "button", class: "act", onclick: () => mark([...todo.map((x) => x.id), picked], true) }, todo.length ? `Can do this and the ${todo.length} before it` : "Can do this"),
    leads.length ? el("h3", {}, "Where it can take you") : null, leads.length ? el("ul", {}, ...leads.slice(0, 8).map((x) => link(x)), leads.length > 8 ? el("li", { class: "dim" }, `and ${leads.length - 8} more`) : null) : null,
    together ? el("h3", {}, "Try it together") : null, together ? el("p", {}, together.do) : null, together ? el("p", { class: "dim" }, `Look for: ${together.look_for}`) : null,
    app ? el("a", { href: `../#${app.exercise}` }, "Practice it in the music app") : null,
    mode === "needs" ? el("h3", {}, "Longest run") : null, mode === "needs" ? el("ol", {}, ...run.map((id) => link(byId.get(id)))) : null];
}

/* ---------- moving around ---------- */
function draw() {
  $("all").hidden = $("modes").hidden = !picked;
  document.body.classList.toggle("chain", !!picked);
  $("title").textContent = picked ? byId.get(picked).name : "Skill map";
  document.querySelectorAll("#modes button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === mode));
  panel.replaceChildren(...(picked ? wordsChain() : wordsAll()).filter(Boolean));
  panel.scrollTop = 0;
  $("views").hidden = !!picked;
  document.querySelectorAll("#views button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
  picked ? drawChain() : view === "child" ? drawChild() : drawAll();
}
function center() { const n = map.querySelector(".picked"); if (n) n.scrollIntoView({ block: mode === "needs" ? "end" : "start", inline: "center" }); if (n) scroll.scrollTop += mode === "needs" ? 40 : -40; }
function open(id) { location.hash = id ? `${id}/${id === picked ? mode : byId.get(id).needs.length ? "needs" : "leads"}` : ""; }
function route() {
  const [id, m] = decodeURIComponent(location.hash.slice(1)).split("/"), was = picked;
  if (!was && map.firstChild) place = { x: scroll.scrollLeft, y: scroll.scrollTop };
  if (full.has(id) && !byId.has(id)) choose(new Set([...active, full.get(id).subject]));
  picked = byId.has(id) ? id : null;
  mode = m === "leads" ? "leads" : "needs";
  draw();
  if (picked) center(); else scroll.scrollTo(place.x, place.y);
}
function mark(ids, yes) { ids.forEach((id) => (yes ? known.add(id) : known.delete(id))); try { localStorage.setItem(KEY, JSON.stringify([...known])); } catch { /* not kept */ } const { scrollLeft: x, scrollTop: y } = scroll; draw(); scroll.scrollTo(x, y); }
$("views").onclick = (e) => { if (e.target.dataset.view) { view = e.target.dataset.view; place = { x: 0, y: 0 }; draw(); scroll.scrollTo(place.x, place.y); } };
$("all").onclick = () => open(null);
$("modes").onclick = (e) => { const m = e.target.dataset.mode; if (m) location.hash = `${picked}/${m}`; };
$("find").oninput = (e) => { const s = skills.find((x) => x.name.toLowerCase() === e.target.value.trim().toLowerCase()); if (s) { e.target.value = ""; e.target.blur(); open(s.id); } };
addEventListener("keydown", (e) => { if (e.key === "Escape" && picked) open(null); });
addEventListener("hashchange", route);
let size = scroll.clientWidth;
addEventListener("resize", () => { if (scroll.clientWidth === size) return; size = scroll.clientWidth; if (picked) { drawChain(); center(); } else { place = { x: 0, y: 0 }; draw(); scroll.scrollTo(place.x, place.y); } });
choose(active);
route();
