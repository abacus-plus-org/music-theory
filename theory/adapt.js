// Chooses what to ask and how hard to make it, from how the player is doing.
export const emptyProgress = () => ({ level: 0, auto: true, since: 0, recent: [], items: {}, answered: 0, right: 0 });

export function median(list) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Missed and slow items come back sooner; ones answered well fade but never vanish.
export function itemWeight(item, typicalMs) {
  if (!item) return 2;
  let w = item.streak === 0 ? 5 : item.streak === 1 ? 2 : item.streak < 4 ? 1 : 0.5;
  if (typicalMs && item.ms > typicalMs * 1.5) w += 1;
  return w;
}

export function picker(progress, last, random = Math.random) {
  const typical = median(Object.values(progress.items).map((i) => i.ms).filter(Boolean));
  return (list, keyOf = (x) => String(x)) => {
    const others = list.filter((x) => keyOf(x) !== last), from = others.length ? others : list;
    const w = from.map((x) => itemWeight(progress.items[keyOf(x)], typical));
    let r = random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < from.length; i++) if ((r -= w[i]) < 0) return from[i];
    return from[from.length - 1];
  };
}

// Returns { progress, change }: change is 1 for a harder level, -1 for an easier one, else 0.
export function update(progress, { item, firstTry, ms }, levels, { up = 4 } = {}) {
  const p = structuredClone(progress);
  const it = p.items[item] || { asked: 0, right: 0, streak: 0, ms: 0 };
  it.asked++; p.answered++; p.since++;
  if (firstTry) {
    it.right++; it.streak++; p.right++;
    if (ms < 30000) it.ms = Math.round(it.ms ? it.ms * 0.6 + ms * 0.4 : ms); // longer is a break, not an answer
  } else it.streak = 0;
  p.items[item] = it;
  p.recent = [...p.recent, firstTry ? 1 : 0].slice(-10);
  let change = 0;
  if (p.auto) {
    const sum = (n) => p.recent.slice(-n).reduce((a, b) => a + b, 0);
    if (((p.since >= up && sum(up) === up) || (up < 8 && p.since >= 8 && sum(8) >= 7)) && p.level < levels - 1) change = 1;
    else if (p.since >= 6 && sum(6) <= 2 && p.level > 0) change = -1;
    if (change) { p.level += change; p.since = 0; p.recent = []; }
  }
  return { progress: p, change };
}
