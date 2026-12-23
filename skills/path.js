// The rules for the skill map. No screen code, no order written down anywhere.
export const SUBJECTS = ["think", "reading", "writing", "math", "music"];

export const met = (skill, known) => skill.needs.every((id) => known.has(id));

// What to offer next: everything whose needs are met. Skills an earlier one already helped come
// first, then the ones that lead to the most, so a child is never sent somewhere cold.
export function next(skills, known) {
  const helped = (s) => skills.filter((x) => known.has(x.id) && x.helps?.includes(s.id)).length;
  const opens = (s) => skills.filter((x) => x.needs.includes(s.id)).length;
  return skills.filter((s) => !known.has(s.id) && met(s, known))
    .sort((a, b) => a.about - b.about || helped(b) - helped(a) || opens(b) - opens(a));
}

// Everything still to learn on the way to one skill, in an order that works.
export function pathTo(skills, id, known = new Set()) {
  const out = [], seen = new Set();
  const visit = (i) => {
    if (seen.has(i) || known.has(i)) return;
    seen.add(i);
    const s = skills.find((x) => x.id === i);
    s.needs.forEach(visit);
    out.push(s);
  };
  visit(id);
  return out;
}

// Every skill that can't be reached without this one.
export function buildsOn(skills, id) {
  const out = new Set(), visit = (i) => { for (const s of skills) if (s.needs.includes(i) && !out.has(s.id)) { out.add(s.id); visit(s.id); } };
  visit(id);
  return skills.filter((s) => out.has(s.id));
}

// The longest run of skills, one needing the next, that ends at this one.
export function longestRun(skills, id, memo = new Map()) {
  if (memo.has(id)) return memo.get(id);
  const s = skills.find((x) => x.id === id);
  const best = s.needs.map((n) => longestRun(skills, n, memo)).reduce((a, b) => (b.length > a.length ? b : a), []);
  memo.set(id, [...best, s]);
  return memo.get(id);
}

export function problems(skills, activities) {
  const out = [], ids = new Map();
  for (const s of skills) { if (ids.has(s.id)) out.push(`${s.id} appears twice`); ids.set(s.id, s); }
  for (const s of skills) {
    if (!s.name || !s.can) out.push(`${s.id} needs a short name and a "can" sentence`);
    for (const id of [...s.needs, ...(s.helps || [])]) if (!ids.has(id)) out.push(`${s.id} links to ${id}, which doesn't exist`);
    for (const id of s.needs) if (ids.get(id)?.about > s.about) out.push(`${s.id} is marked younger than ${id}, which it needs`);
    for (const id of s.helps || []) if (ids.has(id) && pathTo(skills, id).includes(s)) out.push(`${s.id} helps ${id}, but is already needed for it`);
    for (const id of s.helps || []) if (ids.has(id) && pathTo(skills, s.id).some((x) => x.id === id)) out.push(`${s.id} helps ${id}, but can only come after it`);
    // A link that another link already implies only adds clutter.
    for (const id of s.needs) if (s.needs.some((o) => o !== id && ids.has(o) && pathTo(skills, o).some((x) => x.id === id && o !== id))) out.push(`${s.id} doesn't need to list ${id}: something else it needs already covers it`);
  }
  for (const a of activities) if (!ids.has(a.skill)) out.push(`An activity points to ${a.skill}, which doesn't exist`);
  // Anything still unreachable once everything reachable is known sits in a loop.
  const known = new Set();
  for (let more = true; more; ) { more = false; for (const s of skills) if (!known.has(s.id) && met(s, known)) { known.add(s.id); more = true; } }
  for (const s of skills) if (!known.has(s.id)) out.push(`${s.id} can never be reached`);
  return out;
}
