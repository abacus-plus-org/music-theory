// Plays through the app in Chromium with a simulated MIDI keyboard.
// Needs Playwright: npm install --no-save playwright && npx playwright install chromium
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { parseNote } from "../theory/notes.js";

const PORT = 8123, URL_ = `http://localhost:${PORT}/`;
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const server = spawn("python3", [new URL("../serve.py", import.meta.url).pathname, "--port", PORT, "--no-open"]);
await new Promise((r) => server.stdout.once("data", r));
const browser = await chromium.launch();

function fakeMidi({ permission, plugged }) {
  const fake = (window.fake = { requests: 0, closed: 0, plugged, name: "Garagekey Mini", accesses: [], permission, status: null });
  const makePort = () => ({ id: "1", name: fake.name, type: "input", state: "connected", connection: "closed", onmidimessage: null,
    open() { this.connection = "open"; return Promise.resolve(this); }, close() { fake.closed++; this.connection = "closed"; return Promise.resolve(this); } });
  navigator.requestMIDIAccess = async () => {
    fake.requests++;
    if (fake.fail) throw new DOMException("no", fake.fail);
    const a = new EventTarget();
    a.inputs = new Map(fake.plugged ? [["1", makePort()]] : []);
    fake.accesses.push(a);
    if (fake.permission !== "granted") { fake.permission = "granted"; }
    return a;
  };
  navigator.permissions.query = async () => (fake.status = { state: fake.permission, onchange: null });
  fake.send = (...b) => { const p = fake.accesses.at(-1).inputs.get("1"); if (p && p.onmidimessage) p.onmidimessage({ data: new Uint8Array(b), timeStamp: performance.now() }); };
  fake.plug = (on) => { fake.plugged = on; const a = fake.accesses.at(-1); if (on) a.inputs.set("1", makePort()); else { a.inputs.get("1").state = "disconnected"; a.inputs.delete("1"); } for (let i = 0; i < 5; i++) a.dispatchEvent(new Event("statechange")); };
}

async function open({ permission = "granted", plugged = true, hash = "", size = { width: 1280, height: 800 }, touch = false } = {}) {
  const context = await browser.newContext({ viewport: size, hasTouch: touch, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && page.errors.push(m.text()));
  await page.addInitScript(fakeMidi, { permission, plugged });
  await page.goto(URL_ + hash);
  await page.waitForSelector("h1, h2");
  return page;
}
const play = (page, midi) => page.evaluate((m) => { fake.send(0x90, m, 90); fake.send(0x90, m, 0); }, midi);
const target = (page) => page.evaluate(() => document.querySelector(".paper .note:not(.ghost)").dataset.note);
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const chip = (page) => page.textContent("#connection");
const noOverflow = async (page) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, "page scrolls sideways");

async function doLearn(page) {
  for (;;) {
    while (await page.$(".note.current")) await play(page, parseNote(await page.getAttribute(".note.current", "data-note")).midi);
    const text = await page.textContent(".actions .primary");
    await page.click(".actions .primary");
    if (text === "Start practice") return;
  }
}
async function doPractice(page) {
  for (let i = 0; i < 400; i++) {
    if (await page.$(".result")) return i;
    if (await page.$(".paper .note.right")) { await page.waitForTimeout(30); continue; }
    await play(page, parseNote(await target(page)).midi);
  }
  throw new Error("practice never ended");
}
async function doTune(page) {
  while (await page.$(".note.current")) await play(page, parseNote(await page.getAttribute(".note.current", "data-note")).midi);
}
async function doCheck(page, wrong = 0) {
  for (let i = 0; i < 12; i++) {
    await page.waitForFunction((n) => document.querySelector(".count")?.textContent.startsWith(n + " "), i + 1);
    const m = parseNote(await target(page)).midi;
    await play(page, i < wrong ? m + 1 : m);
  }
  await page.waitForSelector(".result");
  return page.textContent(".result h2");
}

const tests = {
  async "whole unit by MIDI"() {
    const page = await open();
    assert.equal(await chip(page), "Garagekey Mini");
    await shot(page, "home");
    assert.equal(await page.$$eval(".step.locked", (x) => x.length), 2);
    for (const id of ["c4-g4", "a4-c5", "d5-g5"]) {
      await page.goto(`${URL_}#/${id}/learn`);
      await page.waitForSelector(".note.current");
      if (id === "c4-g4") await shot(page, "learn");
      await doLearn(page);
      await page.waitForSelector(".pips");
      if (id === "c4-g4") {
        const m = parseNote(await target(page)).midi;
        await play(page, m + 12);
        assert.match(await page.textContent(".feedback"), /wrong octave.*one octave lower/);
        await play(page, m === 60 ? 64 : 60);
        assert.match(await page.textContent(".feedback"), /That was [CE]\. Try again/);
        await shot(page, "practice-miss");
        await play(page, m === 60 ? 64 : 60);
        assert.ok(await page.$(".key.hint"), "second miss marks the key");
      }
      await doPractice(page);
      if (id === "c4-g4") await shot(page, "practice-done");
      await page.click(".result .primary");
      await page.waitForSelector(".sheet");
      for (let i = 0; i < 5; i++) await play(page, parseNote(await page.getAttribute(".note.current", "data-note")).midi);
      await shot(page, "tune-" + id);
      await doTune(page);
      assert.match(await page.textContent(".feedback"), /without a slip/);
      await page.click(".actions .primary");
      if (id === "c4-g4") {
        await page.waitForSelector(".count");
        assert.equal(await doCheck(page, 2), "10 of 12");
        await page.click("text=Try again");
      }
      await page.waitForFunction(() => document.querySelector(".count")?.textContent === "1 of 12");
      assert.equal(await doCheck(page), "12 of 12. Passed.");
      await shot(page, "check-" + id);
    }
    await page.goto(URL_ + "#/");
    await page.waitForSelector(".home");
    assert.equal(await page.$$eval(".step.passed", (x) => x.length), 3);
    assert.equal(await page.$(".due"), null);
    await page.evaluate(() => { const k = "music-theory.v1", d = JSON.parse(localStorage[k]); d.review["treble-staff"].due = 1; localStorage[k] = JSON.stringify(d); });
    await page.reload();
    await page.waitForSelector(".due");
    assert.deepEqual(page.errors, []);
  },
  async "unplug, replug, held keys and returning to the tab"() {
    const page = await open({ hash: "#/c4-g4/practice" });
    await page.evaluate(() => fake.send(0x90, 72, 90));
    assert.ok(await page.$('.key.down[data-midi="72"]'));
    await page.evaluate(() => fake.plug(false));
    await page.waitForFunction(() => document.getElementById("connection").textContent === "No keyboard");
    assert.equal(await page.$(".key.down"), null, "a key stuck down after unplugging");
    await page.evaluate(() => fake.plug(true));
    await page.waitForFunction(() => document.getElementById("connection").textContent === "Garagekey Mini");
    await play(page, parseNote(await target(page)).midi);
    assert.ok(await page.$(".note.right"), "no input after replugging");
    const before = await page.evaluate(() => fake.requests);
    await page.evaluate(async () => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      await new Promise((r) => setTimeout(r, 1100));
      Object.defineProperty(document, "hidden", { value: false, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      await new Promise((r) => setTimeout(r, 200));
    });
    assert.equal(await page.evaluate(() => fake.requests), before + 1);
    await page.evaluate(() => fake.send(0x90, 72, 90));
    assert.ok(await page.$('.key.down[data-midi="72"]'), "no input after returning to the tab");
    assert.deepEqual(page.errors, []);
  },
  async "a keyboard that appears without any event is found by polling"() {
    const page = await open({ plugged: false });
    assert.equal(await chip(page), "No keyboard");
    await page.evaluate(() => { fake.plugged = true; });
    await page.waitForFunction(() => document.getElementById("connection").textContent === "Garagekey Mini", null, { timeout: 9000 });
  },
  async "asks only after a tap, and explains a block"() {
    const page = await open({ permission: "prompt" });
    assert.equal(await page.evaluate(() => fake.requests), 0);
    await page.click("#connection");
    await page.waitForFunction(() => document.getElementById("connection").textContent === "Garagekey Mini");
    const p2 = await open({ permission: "prompt" });
    await p2.evaluate(() => { fake.fail = "NotAllowedError"; });
    await p2.click("#connection");
    await p2.waitForFunction(() => document.getElementById("connection").textContent === "MIDI is blocked");
  },
  async "phone: taps work and nothing overflows"() {
    for (const [name, size] of [["portrait", { width: 360, height: 740 }], ["landscape", { width: 740, height: 360 }]]) {
      const page = await open({ permission: "prompt", size, touch: true });
      await noOverflow(page);
      await shot(page, `phone-${name}-home`);
      for (const part of ["learn", "practice", "tune"]) {
        await page.goto(`${URL_}#/c4-g4/${part}`);
        await page.waitForSelector(".paper");
        await noOverflow(page);
        if (part !== "tune") {
          const cut = await page.evaluate(() => {
            const area = document.getElementById("main").getBoundingClientRect();
            return [...document.querySelectorAll(".paper, .feedback, .actions, .pips")].filter((x) => x.getBoundingClientRect().bottom > area.bottom + 1).map((x) => x.className);
          });
          assert.deepEqual(cut, [], `${name} ${part}: hidden behind the keys`);
        }
        await shot(page, `phone-${name}-${part}`);
      }
      await page.goto(`${URL_}#/c4-g4/practice`);
      await page.waitForSelector(".pips");
      await page.tap(`.key[data-midi="${parseNote(await target(page)).midi}"]`);
      assert.match(await page.textContent(".feedback"), /^Yes/);
      await page.goto(`${URL_}#/settings`);
      await page.waitForSelector(".settings");
      await noOverflow(page);
      assert.deepEqual(page.errors, []);
    }
  },
  async "settings show the keyboard, presses and a report"() {
    const page = await open({ hash: "#/settings" });
    await play(page, 48);
    await page.waitForSelector(".presses li");
    assert.match(await page.textContent(".devices"), /Miditech Garagekey Mini, 37 keys, normally C3 to C6/);
    assert.match(await page.textContent(".presses"), /C3 MIDI 48/);
    await shot(page, "settings");
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  if (process.argv[2] && !name.includes(process.argv[2])) continue;
  try { await run(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n" + e.stack); }
}
await browser.close();
server.kill();
process.exit(failed ? 1 : 0);
