// Lays out a dependency chain in rows, top to bottom, with lines routed around the boxes.
// from "end": each skill sits just high enough above what it leads to; "start": just below what it needs.
export function layered(ids, edges, { from, nodeWidth, height, rowGap }) {
  const out = new Map(ids.map((i) => [i, []])), into = new Map(ids.map((i) => [i, []]));
  for (const [a, b] of edges) { out.get(a).push(b); into.get(b).push(a); }
  const far = (next) => { const memo = new Map(), f = (i) => { if (!memo.has(i)) memo.set(i, Math.max(0, ...next.get(i).map((n) => f(n) + 1))); return memo.get(i); }; ids.forEach(f); return memo; };
  const depth = far(from === "end" ? out : into), last = Math.max(...depth.values());
  const rowOf = (i) => (from === "end" ? last - depth.get(i) : depth.get(i));

  // A line that skips rows gets a narrow stand-in on each, so boxes make room for it.
  const rows = Array.from({ length: last + 1 }, () => []), links = [], routes = [];
  const add = (id, row, w) => { const n = { id, row, w, up: [], down: [], x: 0 }; rows[row].push(n); return n; };
  const nodes = new Map(ids.map((i) => [i, add(i, rowOf(i), nodeWidth)]));
  for (const [a, b] of edges) {
    const route = [nodes.get(a)];
    for (let r = rowOf(a) + 1; r < rowOf(b); r++) route.push(add(null, r, 8));
    route.push(nodes.get(b));
    route.slice(1).forEach((n, i) => { links.push([route[i], n]); route[i].down.push(n); n.up.push(route[i]); });
    routes.push({ from: a, to: b, route });
  }

  const mean = (list) => list.reduce((s, n) => s + n.x, 0) / list.length;
  rows.forEach((r) => r.forEach((n, i) => { n.x = i; }));
  const crossings = () => { let c = 0; for (const r of rows) { const e = r.flatMap((n) => n.down.map((d) => [n.x, d.x])); for (let i = 0; i < e.length; i++) for (let j = 0; j < i; j++) if ((e[i][0] - e[j][0]) * (e[i][1] - e[j][1]) < 0) c++; } return c; };
  const order = () => rows.map((r) => [...r]);
  let best = order(), least = crossings();
  for (let pass = 0; pass < 24; pass++) {
    const down = pass % 2 === 0, side = down ? "up" : "down";
    for (const r of down ? rows : [...rows].reverse()) {
      const want = new Map(r.map((n) => [n, n[side].length ? mean(n[side]) : n.x]));
      r.sort((a, b) => want.get(a) - want.get(b)).forEach((n, i) => { n.x = i; });
    }
    const c = crossings();
    if (c < least) { least = c; best = order(); }
  }
  // Then slide everything toward its neighbors without overlapping.
  const gap = (a, b) => (a.w + b.w) / 2 + 12;
  for (const r of best) { let x = 0; r.forEach((n, i) => { x += i ? gap(r[i - 1], n) : 0; n.x = x; }); const mid = x / 2; r.forEach((n) => { n.x -= mid; }); }
  for (let pass = 0; pass < 40; pass++) for (const r of pass % 2 ? best : [...best].reverse()) {
    const want = r.map((n) => { const near = [...n.up, ...n.down]; return near.length ? mean(near) : n.x; });
    const lo = [], hi = [];
    r.forEach((n, i) => { lo[i] = i ? Math.max(want[i], lo[i - 1] + gap(r[i - 1], n)) : want[i]; });
    for (let i = r.length - 1; i >= 0; i--) hi[i] = i < r.length - 1 ? Math.min(want[i], hi[i + 1] - gap(r[i], r[i + 1])) : want[i];
    r.forEach((n, i) => { n.x = (lo[i] + hi[i]) / 2; });
  }
  const all = best.flat(), min = Math.min(...all.map((n) => n.x - n.w / 2)) - 10, width = Math.max(...all.map((n) => n.x + n.w / 2)) - min + 10;
  const y = (row) => 14 + height / 2 + row * rowGap;
  for (const n of all) { n.x -= min; n.y = y(n.row); }
  const lines = routes.map(({ from: a, to: b, route }) => {
    let d = `M${route[0].x} ${route[0].y + height / 2}`;
    route.slice(1).forEach((n, i) => { const p = route[i], y1 = p.y + height / 2, y2 = n.y - height / 2, m = (y1 + y2) / 2; d += `C${p.x} ${m} ${n.x} ${m} ${n.x} ${y2}`; if (!n.id) d += `V${n.y + height / 2}`; });
    return { from: a, to: b, d };
  });
  return { at: nodes, lines, width, height: y(last) + height / 2 + 14 };
}
