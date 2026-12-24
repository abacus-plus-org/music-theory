// Places skills around the child: what they can do in the middle, then outward by how much
// has to be learned first. Nothing here is a fixed level; it all moves as they learn.
//
// distance(id): 0 = ready now, 1 = one skill to learn first, and so on (longest run still missing)
export function distances(skills, known) {
  const byId = new Map(skills.map((s) => [s.id, s])), memo = new Map();
  const far = (id) => { if (!memo.has(id)) memo.set(id, Math.max(0, ...byId.get(id).needs.filter((n) => !known.has(n)).map((n) => far(n) + 1))); return memo.get(id); };
  for (const s of skills) if (!known.has(s.id)) far(s.id);
  return memo;
}

const WIDE = 1.28; // names are wider than tall, so the rings are too

export function horizon(skills, known, { w, h }) {
  const dist = distances(skills, known), max = Math.max(2, ...dist.values());
  const mine = skills.filter((s) => known.has(s.id));
  const core = 48 + 9.5 * Math.sqrt(mine.length);
  const ring = { ready: core + 82, next: core + 172, near: core + 232, far: core + 330, rim: Math.max(core + 400, (skills.filter((s) => s.subject === "world").length * (w + 12)) / (Math.PI * 2 * 1.14)) };
  const items = [];
  const kindOf = (s) => (dist.get(s.id) === 0 ? "ready" : s.subject === "world" ? "rim" : dist.get(s.id) === 1 ? "next" : "dot");

  // Each subject gets a slice sized by how much of it needs room for a name.
  const slices = new Map();
  for (const s of skills) if (!known.has(s.id) && s.subject !== "world") { const k = kindOf(s); slices.set(s.subject, (slices.get(s.subject) || 0.6) + (k === "ready" ? 1 : k === "next" ? 0.8 : 0.12)); }
  const total = [...slices.values()].reduce((a, b) => a + b, 0) || 1;
  let turn = -Math.PI * 0.75;
  const angle = new Map();
  for (const [subject, size] of slices) {
    const span = (size / total) * Math.PI * 2;
    for (const kind of ["ready", "next", "dot"]) {
      const group = skills.filter((s) => s.subject === subject && !known.has(s.id) && kindOf(s) === kind);
      const want = (s) => { const a = s.needs.map((n) => angle.get(n)).filter((x) => x !== undefined); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : 0; };
      group.sort((a, b) => dist.get(a.id) - dist.get(b.id));
      if (kind !== "dot") group.sort((a, b) => want(a) - want(b));
      group.forEach((s, i) => angle.set(s.id, turn + span * (kind === "dot" ? 0.08 + 0.84 * ((i * 0.618) % 1) : (i + 0.5) / group.length)));
    }
    turn += span;
  }
  // Real subjects sit on the side of what feeds them.
  const byId = new Map(skills.map((s) => [s.id, s]));
  const pull = (id, sum = [0, 0], seen = new Set()) => { for (const n of byId.get(id).needs) if (!seen.has(n)) { seen.add(n); const a = angle.get(n); if (a !== undefined && byId.get(n).subject !== "world") { sum[0] += Math.cos(a); sum[1] += Math.sin(a); } else pull(n, sum, seen); } return sum; };
  const world = skills.filter((s) => s.subject === "world" && !known.has(s.id)).map((s) => { const [x, y] = pull(s.id); return { s, a: x || y ? Math.atan2(y, x) : -Math.PI / 2 }; }).sort((p, q) => p.a - q.a);
  const rim = world.filter(({ s }) => kindOf(s) === "rim");
  rim.forEach((r, i) => angle.set(r.s.id, -Math.PI + ((i + 0.5) / rim.length) * Math.PI * 2));
  world.filter(({ s }) => kindOf(s) === "ready").forEach((r) => angle.set(r.s.id, r.a));

  for (const s of skills) {
    if (known.has(s.id)) continue;
    const kind = kindOf(s), d = dist.get(s.id), a = angle.get(s.id);
    const r = kind === "dot" ? ring.near + ((d - 2) / Math.max(1, max - 2)) * (ring.far - ring.near) : ring[kind];
    items.push({ id: s.id, kind, r, x: Math.cos(a) * r * WIDE, y: Math.sin(a) * r, w: kind === "dot" ? 16 : w, h: kind === "dot" ? 16 : h });
  }
  // Nudge apart whatever overlaps, then ease back toward the right distance.
  for (let pass = 0; pass < 400; pass++) {
    for (let i = 0; i < items.length; i++) for (let j = 0; j < i; j++) {
      const p = items[i], q = items[j], dx = p.x - q.x, dy = p.y - q.y;
      const ox = (p.w + q.w) / 2 + 7 - Math.abs(dx), oy = (p.h + q.h) / 2 + 6 - Math.abs(dy);
      if (ox <= 0 || oy <= 0) continue;
      if (ox < oy) { const m = (ox / 2) * (dx < 0 ? -1 : 1); p.x += m; q.x -= m; } else { const m = (oy / 2) * (dy < 0 ? -1 : 1); p.y += m; q.y -= m; }
    }
    // Keep names clear of the middle.
    for (const p of items) { const now = Math.hypot(p.x / WIDE, p.y) || 1, least = core + 30 + 12 * Math.abs(p.x / WIDE / now); if (now < least) { p.x *= least / now; p.y *= least / now; } }
    if (pass < 340) for (const p of items) { const now = Math.hypot(p.x / WIDE, p.y) || 1, k = 1 + (p.r / now - 1) * 0.12; p.x *= k; p.y *= k; }
  }
  mine.forEach((s, i) => { const a = (i + 12) * 2.39996, r = 9.5 * Math.sqrt(i + 13); items.push({ id: s.id, kind: "have", x: Math.cos(a) * r * WIDE, y: Math.sin(a) * r, w: 15, h: 15 }); });

  const left = Math.min(...items.map((p) => p.x - p.w / 2), -core * WIDE) - 12, top = Math.min(...items.map((p) => p.y - p.h / 2), -core) - 12;
  const right = Math.max(...items.map((p) => p.x + p.w / 2), core * WIDE) + 12, bottom = Math.max(...items.map((p) => p.y + p.h / 2), core) + 12;
  for (const p of items) { p.x -= left; p.y -= top; }
  return { items, dist, center: { x: -left, y: -top }, core: { rx: core * WIDE, ry: core }, reach: { rx: (ring.ready + 46) * WIDE, ry: ring.ready + 46 }, width: right - left, height: bottom - top };
}
