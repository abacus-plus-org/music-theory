// Plays every exercise in Chromium with a simulated MIDI keyboard.
// Needs Playwright: npm install --no-save playwright && npx playwright install chromium
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { EXERCISES } from "../exercises/index.js";
const PORT = 8123, URL_ = `http://localhost:${PORT}/`, SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const server = spawn("python3", [new URL("../serve.py", import.meta.url).pathname, "--port", PORT, "--no-open"]);
await new Promise((r) => server.stdout.once("data", r));
const browser = await chromium.launch();

function fakeMidi({ permission, plugged }) {
  const fake = (window.fake = { plugged, requests: 0, accesses: [] });
  const port = () => ({ id: "1", name: "Garagekey Mini", type: "input", state: "connected", connection: "open", onmidimessage: null, open: async () => {}, close: async () => {} });
  navigator.requestMIDIAccess = async () => { fake.requests++; const a = new EventTarget(); a.inputs = new Map(fake.plugged ? [["1", port()]] : []); fake.accesses.push(a); return a; };
  navigator.permissions.query = async () => ({ state: permission });
  const send = (...b) => fake.accesses.at(-1).inputs.get("1")?.onmidimessage?.({ data: new Uint8Array(b), timeStamp: performance.now() });
  window.on = (n) => send(0x90, n, 90); window.off = (n) => send(0x80, n, 0);
  window.plug = (yes) => { const a = fake.accesses.at(-1); fake.plugged = yes; if (yes) a.inputs.set("1", port()); else { a.inputs.get("1").state = "disconnected"; a.inputs.delete("1"); } a.dispatchEvent(new Event("statechange")); };
  Object.defineProperty(window, "mx", { get: () => document.querySelector("music-exercise") });
}
async function open(path, { permission = "granted", plugged = true, size = { width: 1280, height: 800 }, touch = false } = {}) {
  const page = await (await browser.newContext({ viewport: size, hasTouch: touch })).newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && page.errors.push(m.text()));
  await page.addInitScript(fakeMidi, { permission, plugged });
  await page.goto(URL_ + path);
  await page.waitForFunction(() => window.mx?.q);
  await page.waitForTimeout(150);
  return page;
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const answer = (page) => page.evaluate(async () => {
  const { midiOf } = await import("/theory/music.js"), { mode, notes } = mx.q.expect, ns = notes.map((n) => midiOf(n) - 12);
  for (const n of ns) { on(n); if (mode === "sequence") off(n); }
  const done = mx.done, text = mx.message.textContent;
  for (const n of ns) off(n);
  return { done, text, first: mx.session.right };
});
const fits = (page) => page.evaluate(() => {
  const box = mx.root.querySelector(".stage").getBoundingClientRect(), bad = [];
  if (document.documentElement.scrollWidth > innerWidth) bad.push("page is too wide");
  const parts = [...mx.root.querySelectorAll("h2,.paper,.message,.buttons")].map((x) => [x.className || x.tagName, x.getBoundingClientRect()]);
  for (const [n, r] of parts) if (r.top < box.top - 1 || r.bottom > box.bottom + 1) bad.push(n + " spills out of the stage");
  if (mx.keys.root.getBoundingClientRect().bottom > innerHeight + 1) bad.push("keys cut off");
  return bad;
});

const tests = {
  async "every exercise and level can be answered by MIDI"() {
    const page = await open("");
    for (const ex of EXERCISES) for (let l = 0; l < ex.levels.length; l++) {
      await page.evaluate(([id, level]) => { location.hash = id; mx.setAttribute("exercise", id); mx.chooseLevel(String(level)); }, [ex.id, l]);
      for (let i = 0; i < 3; i++) {
        const r = await answer(page);
        assert.ok(r.done && r.first === i + 1, `${ex.id} level ${l + 1}: ${JSON.stringify(r)}`);
        await page.evaluate(() => mx.next());
      }
    }
    assert.deepEqual(page.errors, []);
  },
  async "mistakes, hints, show me and slips"() {
    const page = await open("#build-chord");
    await page.evaluate(() => { mx.exercise = { ...mx.exercise, levels: [{ label: "x", types: ["maj"], roots: ["D"] }] }; mx.next(); });
    await page.evaluate(() => { on(62); on(65); off(65); });
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => mx.misses), 0, "a brushed key counted as a miss");
    await page.evaluate(() => on(65));
    await page.waitForTimeout(150);
    assert.match(await page.evaluate(() => mx.message.textContent), /That's F\./);
    await shot(page, "chord-miss");
    await page.evaluate(() => { off(65); off(62); on(66); on(69); on(74); });
    assert.match(await page.evaluate(() => mx.message.textContent), /put D at the bottom/);
    await page.evaluate(() => { [66, 69, 74].forEach(off); mx.showMe(); });
    await shot(page, "chord-show");
    await page.evaluate(() => { [62, 66, 69].forEach(on); });
    assert.ok(await page.evaluate(() => mx.done && mx.session.right === 0));
    await shot(page, "chord-right");
    await page.waitForFunction(() => !mx.done);
  },
  async "levels rise, and are remembered"() {
    const page = await open("#build-note");
    for (let i = 0; i < 4; i++) { await answer(page); if (i < 3) await page.evaluate(() => mx.next()); }
    await page.waitForFunction(() => /Moving up: Sharps/.test(mx.message.textContent));
    await page.reload();
    await page.waitForFunction(() => window.mx?.q);
    assert.equal(await page.evaluate(() => mx.progress.level), 1);
  },
  async "unplugging lets go of keys; replugging and polling reconnect"() {
    const page = await open("#build-note");
    await page.evaluate(() => { on(90); plug(false); });
    await page.waitForFunction(() => mx.chip.textContent === "Plug in a keyboard");
    assert.equal(await page.evaluate(() => mx.held.size), 0);
    await page.evaluate(() => plug(true));
    await page.waitForFunction(() => mx.chip.textContent === "Garagekey Mini");
    await page.waitForTimeout(50);
    assert.ok((await answer(page)).done);
  },
  async "on-screen keys: chords latch, one tap at a time"() {
    const page = await open("#build-chord", { permission: "prompt", size: { width: 360, height: 740 }, touch: true });
    const notes = await page.evaluate(async () => { const { midiOf } = await import("/theory/music.js"); return mx.q.expect.notes.map(midiOf); });
    for (const n of notes) await page.locator(`.key[data-midi="${n}"]`).tap({ position: { x: 8, y: 80 } });
    assert.ok(await page.evaluate(() => mx.done));
    await page.waitForFunction(() => !mx.done);
    assert.equal(await page.evaluate(() => mx.held.size), 0);
  },
  async "embedding: goal, events, two on a page"() {
    const page = await open("examples/embed.html");
    await page.evaluate(() => { window.got = []; addEventListener("answer", (e) => got.push(e.detail)); });
    for (let i = 0; i < 5; i++) { await answer(page); if (i < 4) await page.evaluate(() => mx.next()); }
    await page.waitForFunction(() => /"asked":5,"right":5/.test(document.getElementById("log").textContent));
    assert.equal(await page.evaluate(() => got.length), 5);
    await shot(page, "embed");
    assert.deepEqual(page.errors, []);
  },
  async "developer panel: live options, A/B, level"() {
    const page = await open("#build-chord");
    const keys = () => page.evaluate(() => getComputedStyle(mx.keys.root).opacity);
    await page.waitForTimeout(350);
    assert.equal(await keys(), "0");
    await page.keyboard.press("`");
    await page.keyboard.press("b");
    const ask = await page.evaluate(() => mx.ask.textContent);
    await page.getByLabel("On-screen piano").selectOption("always");
    await page.waitForTimeout(350);
    assert.equal(await keys(), "1");
    await shot(page, "dev");
    await page.keyboard.press("a");
    await page.waitForTimeout(350);
    assert.equal(await keys(), "0");
    assert.equal(await page.evaluate(() => mx.ask.textContent), ask, "switching changed the question");
    await page.getByLabel("Level", { exact: true }).selectOption("5");
    assert.equal(await page.evaluate(() => mx.progress.level), 5);
    await page.getByLabel("Octave").selectOption("exact");
    await page.keyboard.press("n");
    assert.equal((await answer(page)).done, false, "an octave low should not count now");
    assert.deepEqual(page.errors, []);
    const phone = await open("", { size: { width: 360, height: 740 } });
    await phone.click(".dev-tab");
    await shot(phone, "dev-phone");
  },
  async "layout fits everywhere"() {
    for (const [name, size] of [["desktop", { width: 1280, height: 800 }], ["portrait", { width: 360, height: 740 }], ["landscape", { width: 740, height: 340 }]]) for (const midi of [true, false]) {
      const page = await open("", { size, touch: name !== "desktop", permission: midi ? "granted" : "prompt" });
      for (const ex of EXERCISES) {
        await page.evaluate(([id, l]) => { location.hash = id; mx.setAttribute("exercise", id); mx.chooseLevel(String(l)); mx.misses = 1; mx.miss(61); }, [ex.id, ex.levels.length - 1]);
        await page.waitForTimeout(40);
        assert.deepEqual(await fits(page), [], `${name} ${ex.id} midi=${midi}`);
        if (["read-note", "read-interval", "read-key", "build-scale", "read-chord", "hear-interval"].includes(ex.id) && midi === (name === "desktop")) await shot(page, `${name}-${ex.id}`);
      }
    }
  },
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  if (process.argv[2] && !name.includes(process.argv[2])) continue;
  try { await run(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n" + e.stack.slice(0, 700)); }
}
await browser.close(); server.kill(); process.exit(failed ? 1 : 0);
