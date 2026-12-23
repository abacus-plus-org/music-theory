// The rules for the skill map. No screen code, no order written down anywhere.
export const SUBJECTS = ["think", "letters", "math", "music"];

export const met = (skill, known) => skill.needs.every((id) => known.has(id));

// What to offer next: everything whose needs are met. Skills an earlier one already helped come
// first, then the ones that lead to the most, so a child is never sent somewhere cold.
export function next(skills, known) {
  const helped = (s) => skills.filter((x) => known.has(x.id) && x.helps?.includes(s.id)).length;
  const opens = (s) => skills.filter((x) => x.needs.includes(s.id)).length;
  return skills.filter((s) => !known.has(s.id) && met(s, known))
    .sort((a, b) => a.about - b.about || helped(b) - helped(a) || opens(b) - opens(a));
}

export function problems(skills, activities) {
  const out = [], ids = new Map();
  for (const s of skills) { if (ids.has(s.id)) out.push(`${s.id} appears twice`); ids.set(s.id, s); }
  for (const s of skills) {
    for (const id of [...s.needs, ...(s.helps || [])]) if (!ids.has(id)) out.push(`${s.id} links to ${id}, which doesn't exist`);
    for (const id of s.needs) if (ids.get(id)?.about > s.about) out.push(`${s.id} is marked younger than ${id}, which it needs`);
    if (!activities.some((a) => a.skill === s.id)) out.push(`${s.id} has no activity`);
  }
  for (const a of activities) if (!ids.has(a.skill)) out.push(`An activity points to ${a.skill}, which doesn't exist`);
  // Anything still unreachable once everything reachable is known sits in a loop.
  const known = new Set();
  for (let more = true; more; ) { more = false; for (const s of skills) if (!known.has(s.id) && met(s, known)) { known.add(s.id); more = true; } }
  for (const s of skills) if (!known.has(s.id)) out.push(`${s.id} can never be reached`);
  return out;
}
