// Loads the real extension in Chromium against a stand-in for the exercise pages.
import assert from "node:assert/strict";
import { chromium } from "playwright";
const dir = new URL("../addon", import.meta.url).pathname;
const ctx = await chromium.launchPersistentContext("", { channel: "chromium", args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`] });
await ctx.addInitScript(() => {
  const port = { id: "1", name: "Garagekey Mini", type: "input", state: "connected", connection: "open", onmidimessage: null, open: async () => {}, close: async () => {} };
  const a = new EventTarget(); a.inputs = new Map([["1", port]]);
  navigator.requestMIDIAccess = async () => a;
  navigator.permissions.query = async () => ({ state: "prompt" });
  window.play = (n) => port.onmidimessage({ data: new Uint8Array([0x90, n, 80]) });
  window.hits = [];
});
const piano = `<div role="button" id="k" style="position:absolute;left:20px;top:100px;width:560px;height:180px"></div><canvas width="560" height="180" style="position:absolute;left:20px;top:100px;pointer-events:none"></canvas>
<script>const c=document.querySelector("canvas").getContext("2d");c.fillStyle="#fff";c.fillRect(0,0,560,180);c.fillStyle="#999";for(let i=1;i<15;i++)c.fillRect(Math.round(i*560/15),0,1,180);
k.addEventListener("click",e=>hits.push([Math.round((e.clientX-20)/(560/15)*2)/2,e.clientY>200?"white":"black"].join(" ")))</script>`;
const names = `<canvas width="500" height="300"></canvas>` + ["#", "", "b"].map((a) => [..."CDEFGAB"].map((l) => `<div role="button" onclick="hits.push(this.textContent)" style="display:inline-block;width:60px">${l + a}</div>`).join("")).join("<br>") + `
<script>window.draw=(kind)=>{const c=document.querySelector("canvas"),g=c.getContext("2d");g.clearRect(0,0,500,300);for(let i=0;i<5;i++)g.fillRect(0,80+i*24,500,1);g.beginPath();g.ellipse(300,116,18,11,0,0,7);g.fill();if(kind!=="natural")g.fillRect(250,66,2,65);if(kind==="sharp")g.fillRect(260,66,2,65)}</script>`;
await ctx.route("https://www.musictheory.net/**", (r) => r.fulfill({ contentType: "text/html", body: "<!DOCTYPE html><body>" + (r.request().url().includes("keyboard-reverse") ? piano : r.request().url().includes("/note") ? names : "<p>other</p>") }));
async function open(path) {
  const p = await ctx.newPage();
  await p.goto("https://www.musictheory.net/exercises/" + path);
  const b = p.locator("#s");
  assert.equal(await b.textContent(), "Connect keyboard");
  await b.click();
  await p.waitForFunction(() => document.querySelector("body > div:last-of-type").shadowRoot?.getElementById("s").textContent === "Garagekey Mini");
  return p;
}
const play = (p, n) => p.evaluate((m) => { hits.length = 0; play(m); return hits[0]; }, n);
const k = await open("keyboard-reverse");
assert.equal(await play(k, 60), "0.5 white");
assert.equal(await play(k, 61), "1 black");
assert.equal(await play(k, 71), "6.5 white");
assert.equal(await play(k, 84), "14.5 white");
assert.equal(await play(k, 48), "0.5 white");
assert.equal(await play(k, 70), "6 black");
const n = await open("note");
for (const [kind, midi, want] of [["natural", 71, "B"], ["flat", 71, "Cb"], ["sharp", 70, "A#"], ["flat", 70, "Bb"], ["sharp", 60, "B#"], ["natural", 60, "C"], ["flat", 69, "A"]]) {
  await n.evaluate((x) => draw(x), kind);
  assert.equal(await play(n, midi), want, `${kind} ${midi}`);
}
const o = await open("interval");
await o.evaluate(() => play(60));
assert.match(await o.locator("#n").textContent(), /can't be answered/);
console.log("ok   add-on: connects, presses piano keys, picks the right spelling");
await ctx.close();
