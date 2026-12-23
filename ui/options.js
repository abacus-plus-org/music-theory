// Every behavior worth arguing about, in one place. The defaults are the product;
// dev/panel.js can change them live.
export const SCHEMA = [
  { id: "keys", label: "On-screen piano", choices: { help: "Only when helping", always: "Always", never: "Never" }, value: "help" },
  { id: "help", label: "Show me button", choices: { stuck: "After a miss or 8 seconds", miss: "After a miss", always: "Always", never: "Never" }, value: "stuck" },
  { id: "octave", label: "Octave", choices: { any: "Any octave counts", exact: "Must match the staff" }, value: "any" },
  { id: "answer", label: "Name the answer when it's right", value: true },
  { id: "stray", label: "Draw wrong notes on the staff", value: true },
  { id: "sound", label: "Sound the keys", value: true },
  { id: "pause", label: "Pause after a right answer", min: 0.25, max: 2.5, step: 0.25, unit: "×", value: 1 },
  { id: "up", label: "Right in a row to move up", min: 2, max: 10, step: 1, unit: "", value: 4 },
  { id: "slip", label: "Forgive a brushed key in chords", min: 0, max: 300, step: 10, unit: " ms", value: 90 },
  { id: "staffSize", label: "Staff size", min: 0.5, max: 1.3, step: 0.05, unit: "×", value: 1 },
  { id: "textSize", label: "Text size", min: 0.6, max: 1.6, step: 0.1, unit: "×", value: 1 },
];
export const DEFAULTS = Object.fromEntries(SCHEMA.map((o) => [o.id, o.value]));
export const options = { ...DEFAULTS };
export const changes = new EventTarget();
export function setOptions(next) {
  for (const k of Object.keys(DEFAULTS)) if (typeof next[k] === typeof DEFAULTS[k]) options[k] = next[k];
  changes.dispatchEvent(new Event("change"));
}
