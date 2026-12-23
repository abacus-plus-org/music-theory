// Decides what to ask next and when a skill is learned. No screen code here.
export const STREAK_GOAL = 3;
const MAX_TIMES = 10;

export const emptyStat = () => ({ asked: 0, right: 0, streak: 0, times: [] });

export function record(stat, firstTry, ms) {
  const s = stat ? { ...stat, times: [...stat.times] } : emptyStat();
  s.asked++;
  if (firstTry) {
    s.right++;
    s.streak++;
    if (ms < 20000) s.times = [...s.times, Math.round(ms)].slice(-MAX_TIMES); // longer is a break, not a reading
  } else s.streak = 0;
  return s;
}

export function median(list) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Notes that are missed, slow or not yet learned come up more often.
export function weight(stat, isNew) {
  const s = stat || emptyStat();
  let w = isNew ? 1 + (STREAK_GOAL - Math.min(s.streak, STREAK_GOAL)) : 0.5;
  if (s.asked && s.streak === 0) w += 3;
  const m = median(s.times);
  if (m && m > 3000) w += 1;
  return w;
}

export function pickNext(notes, stats, { last = null, newNotes = notes, random = Math.random } = {}) {
  const pool = notes.length > 1 ? notes.filter((n) => n !== last) : notes;
  const weights = pool.map((n) => weight(stats[n], newNotes.includes(n)));
  let r = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) if ((r -= weights[i]) < 0) return pool[i];
  return pool[pool.length - 1];
}

export const learned = (notes, stats) => notes.every((n) => (stats[n] || emptyStat()).streak >= STREAK_GOAL);

// A fixed-length test that asks every note about equally, never twice in a row.
export function buildCheck(notes, count, random = Math.random) {
  const out = [];
  while (out.length < count) {
    const round = [...notes];
    for (let i = round.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [round[i], round[j]] = [round[j], round[i]];
    }
    if (round.length > 1 && round[0] === out[out.length - 1]) round.push(round.shift());
    out.push(...round);
  }
  return out.slice(0, count);
}

const DAY = 86400000;
// First review two days after a passed check, then at doubling gaps. A miss resets to one day.
export function nextReview(prev, passed, now) {
  const days = !passed ? 1 : prev ? Math.min(prev.days * 2, 60) : 2;
  return { days, due: now + days * DAY };
}
