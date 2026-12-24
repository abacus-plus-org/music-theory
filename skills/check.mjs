// node skills/check.mjs
import { readFileSync } from "node:fs";
import { SUBJECTS, problems } from "./path.js";
import { byId } from "../exercises/index.js";
const read = (n) => JSON.parse(readFileSync(new URL(n + ".json", import.meta.url)));
const skills = SUBJECTS.flatMap((s) => read(s).skills), { activities } = read("activities");
const bad = problems(skills, activities);
for (const a of activities) if (a.app === "music-theory" && !byId(a.exercise)?.levels[a.level - 1]) bad.push(`${a.skill}: no exercise ${a.exercise} level ${a.level}`);
console.log(bad.length ? bad.join("\n") : `${skills.length} skills, ${activities.length} activities, no problems. ${skills.filter((s) => !s.link && !activities.some((a) => a.skill === s.id)).length} skills still need an activity.`);
process.exit(bad.length ? 1 : 0);
