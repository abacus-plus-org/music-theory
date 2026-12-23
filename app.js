// The standalone app: a list of exercises around one <music-exercise>.
import { el } from "./ui/dom.js";
import { EXERCISES, byId } from "./exercises/index.js";
import { localStore } from "./ui/exercise-element.js";

const list = document.getElementById("list"), pick = document.getElementById("pick"), main = document.getElementById("main");
const groups = [...new Set(EXERCISES.map((e) => e.group))];
const exercise = document.createElement("music-exercise");
const LAST = "music-exercise.last";
const remember = (id) => { try { localStorage.setItem(LAST, id); } catch { /* fine */ } };
const recall = () => { try { return localStorage.getItem(LAST); } catch { return null; } };

function draw() {
  const now = exercise.getAttribute("exercise");
  list.replaceChildren(...groups.flatMap((g) => [el("h2", {}, g), ...EXERCISES.filter((e) => e.group === g).map((e) => {
    const p = localStore.get(e.id);
    return el("a", { href: "#" + e.id, "aria-current": e.id === now && "page" }, e.title, p && p.answered ? el("small", {}, `Level ${p.level + 1}`) : null);
  })]));
  pick.replaceChildren(...groups.map((g) => el("optgroup", { label: g }, ...EXERCISES.filter((e) => e.group === g).map((e) => el("option", { value: e.id, selected: e.id === now }, `${g}: ${e.title}`)))));
}
function route() {
  const id = [location.hash.slice(1), recall(), EXERCISES[0].id].find((x) => byId(x));
  remember(id);
  exercise.setAttribute("exercise", id);
  if (!exercise.isConnected) main.replaceChildren(exercise);
  draw();
}
pick.onchange = () => { location.hash = pick.value; pick.blur(); };
addEventListener("hashchange", route);
addEventListener("answer", draw);
addEventListener("levelchange", draw);
route();
