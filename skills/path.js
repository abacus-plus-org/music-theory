// The rules for the skill map. No screen code, no order written down anywhere.
export const SUBJECTS = ["think", "reading", "writing", "math", "science", "music", "world"];

export const met = (skill, known) => skill.needs.every((id) => known.has(id));

// What to offer next: everything whose needs are met. Age is never
// considered. Skills an earlier one already helped come first, then the ones that open the most.
export function next(skills, known) {
  const helped = (s) => skills.filter((x) => known.has(x.id) && x.helps?.includes(s.id)).length;
  const opens = new Map(skills.map((s) => [s.id, buildsOn(skills, s.id).length]));
  return skills.filter((s) => !known.has(s.id) && met(s, known))
    .sort((a, b) => helped(b) - helped(a) || opens.get(b.id) - opens.get(a.id));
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

// The map with only some subjects. A chain that passes through a hidden subject stays joined:
// the link is kept in `needs`, listed in `via`, and `hidden` names what was skipped.
export function scope(skills, subjects) {
  const byId = new Map(skills.map((s) => [s.id, s])), shown = (id) => subjects.has(byId.get(id).subject);
  const list = skills.filter((s) => shown(s.id)).map((s) => {
    const needs = new Set(s.needs.filter(shown)), via = new Set(), hidden = new Set();
    const visit = (id) => { if (shown(id)) { if (!needs.has(id)) via.add(id); } else if (!hidden.has(id)) { hidden.add(id); byId.get(id).needs.forEach(visit); } };
    s.needs.filter((id) => !shown(id)).forEach(visit);
    return { ...s, needs: [...needs, ...via], via: [...via], hidden: [...hidden] };
  });
  // Joining can repeat what another link already covers.
  const above = new Map(list.map((s) => [s.id, new Set(pathTo(list, s.id).map((x) => x.id))]));
  for (const s of list) { s.needs = s.needs.filter((id) => !s.needs.some((o) => o !== id && above.get(o).has(id))); s.via = s.via.filter((id) => s.needs.includes(id)); }
  return list;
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
    if ("about" in s || "age" in s || "grade" in s) out.push(`${s.id} has an age or grade. Use \`needs\` for knowledge, or \`body\` for strength, control, reach or size`);
    // A hand that can't yet hold a pencil is no reason to hold back a mind that can count.
    for (const id of s.needs) if (ids.get(id)?.body && !s.body) out.push(`${s.id} is knowledge, but waits on ${id}, which depends on the body. Use \`helps\`, or find another way to show it`);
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
