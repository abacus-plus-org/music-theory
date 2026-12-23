// Built by addon/build.py. Edit the files in input/ and addon/src/ instead.
(() => {
"use strict";

/* input/parse.js */
// Turns raw MIDI bytes into note events. Keeps running status per device.
function createParser() {
  let status = 0;
  return function parse(bytes) {
    if (!bytes || !bytes.length) return null;
    const first = bytes[0];
    if (first >= 0xf8) return null; // clock, active sensing: leave running status alone
    let i = 0;
    if (first >= 0xf0) { status = 0; return null; }
    if (first >= 0x80) { status = first; i = 1; }
    if (!status) return null;
    const type = status & 0xf0;
    const a = bytes[i], b = bytes[i + 1];
    if (a === undefined) return null;
    if (type === 0x90 && b > 0) return { type: "noteon", note: a, velocity: b };
    if (type === 0x80 || type === 0x90) return { type: "noteoff", note: a, velocity: b || 0 };
    if (type === 0xb0 && a === 64) return { type: "sustain", on: b >= 64 };
    return null;
  };
}

/* input/bridge.js */
// Fallback for Linux machines whose kernel has no ALSA sequencer: Web MIDI fails
// there, so tools/midi-bridge.py reads the keyboard and sends it over a local
// WebSocket. Returns an object shaped like a MIDIAccess.
function connectBridge({ url = "ws://127.0.0.1:8788", timeout = 1000, onClose } = {}) {
  return new Promise((resolve, reject) => {
    let ws, open = false;
    try { ws = new WebSocket(url); } catch (e) { reject(e); return; }
    const access = { inputs: new Map(), onstatechange: null, isBridge: true };
    const changed = (port) => access.onstatechange && access.onstatechange({ port });
    const timer = setTimeout(() => { ws.close(); reject(new Error("bridge timeout")); }, timeout);

    function setDevices(devices) {
      const ids = new Set(devices.map((d) => String(d.id)));
      for (const [id, port] of [...access.inputs]) {
        if (ids.has(id)) continue;
        port.state = "disconnected";
        access.inputs.delete(id);
        changed(port);
      }
      for (const d of devices) {
        const id = String(d.id);
        if (access.inputs.has(id)) continue;
        const port = { id, name: d.name, type: "input", state: "connected", connection: "open", onmidimessage: null };
        access.inputs.set(id, port);
        changed(port);
      }
    }

    ws.onopen = () => { open = true; clearTimeout(timer); resolve(access); };
    ws.onerror = () => { clearTimeout(timer); reject(new Error("bridge unavailable")); };
    ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.type === "devices") setDevices(msg.devices || []);
      else if (msg.type === "midi") {
        const port = access.inputs.get(String(msg.id));
        if (port && port.onmidimessage) {
          port.onmidimessage({ data: new Uint8Array(msg.data), target: port, timeStamp: performance.now() });
        }
      }
    };
    ws.onclose = () => { if (open) { setDevices([]); if (onClose) onClose(access); } };
  });
}

/* input/midi.js */
// MIDI keyboard connection, with no knowledge of any screen.
// The recovery behavior comes from abacus-plus-org/piano (js/app.js).
//
//   const midi = new MidiInput();
//   midi.addEventListener("noteon",  e => e.detail.note, e.detail.velocity, e.detail.device);
//   midi.addEventListener("noteoff", e => e.detail.note);
//   midi.addEventListener("connection", e => e.detail.status, e.detail.devices);
//   midi.start();              // connects silently if already allowed
//   button.onclick = () => midi.connect();   // asks for permission
//
// status: "unsupported" | "insecure" | "prompt" | "connecting" | "denied" |
//         "error" | "no-device" | "connected"

const DEBOUNCE_MS = 200;      // Android fires a burst of statechange events per plug
const POLL_MS = 2000;         // a device can appear without any statechange
const REFRESH_EVERY = 3;      // every third empty poll, replace a possibly stale access
const HIDDEN_REFRESH_MS = 1000; // Android often leaves the access stale after this

class MidiInput extends EventTarget {
  constructor({ bridge = connectBridge } = {}) {
    super();
    this.status = "prompt";
    this.devices = [];
    this.error = "";
    this.access = null;
    this.permission = "unknown";
    this.held = new Map();      // note -> device name
    this.ports = new Set();
    this.parsers = new Map();
    this.connectToBridge = bridge;
    this.request = null;
    this.pollTimer = null;
    this.changeTimer = null;
    this.wakeTimer = null;
    this.polls = 0;
    this.hiddenAt = 0;
    this.stale = false;
    this.onState = () => {
      clearTimeout(this.changeTimer);
      this.changeTimer = setTimeout(() => this.update(), DEBOUNCE_MS);
    };
  }

  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  setStatus(status, devices = [], error = "") {
    const same = status === this.status && error === this.error && devices.join("\n") === this.devices.join("\n");
    this.status = status;
    this.devices = devices;
    this.error = error;
    if (!same) this.emit("connection", { status, devices, error });
  }

  unavailable() {
    if (window.isSecureContext !== true) return "insecure";
    return typeof navigator.requestMIDIAccess === "function" ? "" : "unsupported";
  }

  start() {
    document.addEventListener("visibilitychange", () => (document.hidden ? this.onHidden() : this.onVisible()));
    document.addEventListener("freeze", () => this.onHidden());
    document.addEventListener("resume", () => { this.stale = true; this.onVisible(); });
    window.addEventListener("pageshow", (e) => { if (e.persisted) { this.stale = true; this.onVisible(); } });
    const bad = this.unavailable();
    if (bad) { this.setStatus(bad); return; }
    this.emit("connection", { status: this.status, devices: [], error: "" });
    this.watchPermission();
  }

  async watchPermission() {
    let res;
    try { res = await navigator.permissions.query({ name: "midi", sysex: false }); } catch { return; }
    const apply = () => {
      this.permission = res.state;
      if (res.state === "granted") this.connect({ silent: true });
      else if (!(this.access && this.access.isBridge)) {
        this.release();
        this.setStatus(res.state === "denied" ? "denied" : "prompt");
      }
    };
    apply();
    res.onchange = apply;
    this.permissionStatus = res; // keep a reference, or onchange can be garbage collected
  }

  // Only one request may be in flight; a tap and an automatic connect share it.
  connect({ silent = false } = {}) {
    const bad = this.unavailable();
    if (bad) { this.setStatus(bad); return Promise.resolve(); }
    if (this.access) { this.update(); return Promise.resolve(); }
    if (!silent) this.setStatus("connecting");
    if (this.request) return this.request;
    this.request = this.open(silent).finally(() => { this.request = null; });
    return this.request;
  }

  async open(silent) {
    try {
      this.adopt(await navigator.requestMIDIAccess({ sysex: false }));
    } catch (err) {
      if (err && err.name === "InvalidStateError") {
        try {
          this.adopt(await this.connectToBridge({ onClose: (a) => this.onBridgeClosed(a) }));
          return;
        } catch { /* report the original error below */ }
      }
      const name = (err && err.name) || "Error";
      if (name === "NotAllowedError" || name === "SecurityError") this.setStatus("denied");
      else if (silent && this.status !== "connecting") this.setStatus("prompt");
      else this.setStatus("error", [], name + (err && err.message ? ": " + err.message : ""));
    }
  }

  adopt(access) {
    if (this.access && this.access !== access) this.release();
    this.access = access;
    if (access.addEventListener) access.addEventListener("statechange", this.onState);
    else access.onstatechange = this.onState;
    this.update();
  }

  release() {
    const old = this.access;
    clearTimeout(this.changeTimer);
    clearTimeout(this.pollTimer);
    this.releaseHeld();
    if (!old) return;
    if (old.removeEventListener) old.removeEventListener("statechange", this.onState);
    else old.onstatechange = null;
    for (const port of this.ports) {
      port.onmidimessage = null;
      if (port.close) Promise.resolve(port.close()).catch(() => {});
    }
    this.ports.clear();
    this.parsers.clear();
    this.access = null;
  }

  async refresh() {
    if (this.request || !this.access || this.access.isBridge) return this.request;
    this.request = (async () => {
      try { this.adopt(await navigator.requestMIDIAccess({ sysex: false })); } catch { /* keep the old one */ }
    })().finally(() => { this.request = null; });
    return this.request;
  }

  // Attach to every connected input, let go of the rest, and report.
  update() {
    if (!this.access) return;
    const live = [];
    for (const port of this.access.inputs.values()) if (port.state !== "disconnected") live.push(port);
    let lost = false;
    for (const port of this.ports) {
      if (live.includes(port)) continue;
      port.onmidimessage = null;
      this.ports.delete(port);
      this.parsers.delete(port);
      lost = true;
    }
    if (lost) this.releaseHeld();
    for (const port of live) {
      if (!this.ports.has(port)) {
        this.ports.add(port);
        this.parsers.set(port, createParser());
        port.onmidimessage = (e) => this.onMessage(port, e);
      }
      // Some Android browsers leave a connected port closed until open() is called.
      if (port.open && port.connection !== "open") Promise.resolve(port.open()).catch(() => {});
    }
    const names = live.map((p) => p.name || "MIDI device");
    this.setStatus(names.length ? "connected" : "no-device", names);
    clearTimeout(this.pollTimer);
    if (names.length) this.polls = 0;
    else if (!document.hidden) this.pollTimer = setTimeout(() => this.poll(), POLL_MS);
  }

  async poll() {
    this.polls++;
    if (this.polls % REFRESH_EVERY === 0) await this.refresh();
    this.update();
  }

  onMessage(port, e) {
    const ev = this.parsers.get(port)(e.data);
    if (!ev) return;
    const detail = { ...ev, device: port.name || "", source: "midi", time: e.timeStamp || performance.now() };
    if (ev.type === "noteon") this.held.set(ev.note, detail.device);
    if (ev.type === "noteoff") this.held.delete(ev.note);
    this.emit(ev.type, detail);
  }

  // Notes let go while the tab is frozen, or the cable is out, never send a note-off.
  releaseHeld() {
    const notes = [...this.held];
    this.held.clear();
    for (const [note, device] of notes) {
      this.emit("noteoff", { type: "noteoff", note, velocity: 0, device, source: "midi", time: performance.now() });
    }
  }

  onHidden() {
    if (!this.hiddenAt) this.hiddenAt = performance.now();
    clearTimeout(this.pollTimer);
    this.releaseHeld();
  }

  onVisible() {
    clearTimeout(this.wakeTimer);
    this.wakeTimer = setTimeout(async () => {
      if (document.hidden || !this.access) return;
      const away = this.hiddenAt ? performance.now() - this.hiddenAt : 0;
      const need = this.stale || away >= HIDDEN_REFRESH_MS;
      this.hiddenAt = 0;
      this.stale = false;
      if (need) await this.refresh();
      this.update();
    }, 50);
  }

  onBridgeClosed(access) {
    if (this.access !== access) return;
    this.release();
    this.setStatus("error", [], "The local MIDI bridge stopped. Start it again, then connect.");
  }
}

/* src/answer.js */
// Answers a musictheory.net exercise from a MIDI note by pressing the page's own controls.
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const WHITE = [0, 2, 4, 5, 7, 9, 11];
const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

function press(el, x, y) {
  const down = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1, isPrimary: true, pointerType: "mouse", view: window };
  const up = { ...down, buttons: 0 };
  el.dispatchEvent(new PointerEvent("pointerdown", down));
  el.dispatchEvent(new MouseEvent("mousedown", down));
  el.dispatchEvent(new PointerEvent("pointerup", up));
  el.dispatchEvent(new MouseEvent("mouseup", up));
  el.dispatchEvent(new MouseEvent("click", up));
}

const canvasPixels = (c) => { try { return c.getContext("2d").getImageData(0, 0, c.width, c.height); } catch { return null; } };

// The on-screen piano: one wide, unlabeled button exactly covering a canvas.
function findPiano() {
  for (const el of document.querySelectorAll('[role="button"]')) {
    if (el.textContent.trim() || el.getAttribute("aria-label")) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 200 || r.height < 60) continue;
    const canvases = [...document.querySelectorAll("canvas")].filter((c) => {
      const q = c.getBoundingClientRect();
      return Math.abs(q.x - r.x) < 3 && Math.abs(q.y - r.y) < 3 && Math.abs(q.width - r.width) < 3 && Math.abs(q.height - r.height) < 3;
    });
    if (canvases.length) return { el, r, whites: countWhites(canvases) };
  }
  return null;
}

// Count the lines between white keys near the bottom edge. Starts on C, whole octaves plus one.
function countWhites(canvases) {
  for (const c of canvases) {
    const p = canvasPixels(c);
    if (!p) continue;
    const y = Math.floor(c.height * 0.88);
    let lines = 0, inLine = false;
    for (let x = Math.floor(c.width * 0.01); x < c.width * 0.99; x++) {
      const i = (y * c.width + x) * 4;
      const line = p.data[i + 3] > 60 && p.data[i] < 215 && p.data[i + 1] < 215;
      if (line && !inLine) lines++;
      inLine = line;
    }
    if (lines >= 7 && lines % 7 === 0) return lines + 1;
  }
  return 15;
}

function noteButtons() {
  const out = [];
  for (const el of document.querySelectorAll('[role="button"]')) {
    const m = /^([A-G])\s*([#♯b♭]?)$/.exec(el.textContent.trim());
    if (!m || !visible(el)) continue;
    const acc = m[2] === "" ? "natural" : "#♯".includes(m[2]) ? "sharp" : "flat";
    out.push({ el, acc, pc: (NAMES[m[1]] + (acc === "sharp" ? 1 : acc === "flat" ? 11 : 0)) % 12 });
  }
  return out.length >= 7 ? out : [];
}

// One piano key can be B or C-flat. The player sees which on the staff, so look too:
// count tall upright strokes right of the clef. A flat has one, a sharp two, none is natural.
function shownAccidental(image) {
  const { data, width: w, height: h } = image;
  const x0 = Math.floor(w * 0.2);
  const dark = (x, y) => { const i = (y * w + x) * 4; return data[i + 3] > 110 && data[i] < 110 && data[i + 1] < 125 && data[i + 2] < 110; };
  const rows = [];
  for (let y = 0; y < h; y++) {
    let n = 0;
    for (let x = x0; x < w; x += 4) if (dark(x, y)) n++;
    if (n > ((w - x0) / 4) * 0.8 && (!rows.length || y - rows[rows.length - 1] > 3)) rows.push(y);
  }
  if (rows.length < 5) return null;
  const space = rows[1] - rows[0];
  let strokes = 0, inStroke = false;
  for (let x = x0; x < w; x++) {
    let run = 0, best = 0;
    for (let y = 0; y < h; y++) { run = dark(x, y) ? run + 1 : 0; if (run > best) best = run; }
    const tall = best > space * 1.6;
    if (tall && !inStroke) strokes++;
    inStroke = tall;
  }
  return ["natural", "flat", "sharp"][strokes] || null;
}

function accidentalOnPage() {
  const c = [...document.querySelectorAll("canvas")].filter(visible).sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const image = c && canvasPixels(c);
  return image ? shownAccidental(image) : null;
}

const supported = () => (findPiano() ? "piano" : noteButtons().length ? "names" : null);

// prefer: "sharp" or "flat", for black keys when the page doesn't show which.
function answer(midi, prefer = "sharp") {
  const piano = findPiano();
  if (piano) {
    const top = 60 + ((piano.whites - 1) / 7) * 12;
    let n = midi;
    while (n < 60) n += 12;
    while (n > top) n -= 12;
    const pc = n % 12, octave = Math.floor((n - 60) / 12), white = WHITE.indexOf(pc), w = piano.r.width / piano.whites;
    const col = octave * 7 + (white >= 0 ? white + 0.5 : WHITE.indexOf(pc - 1) + 1);
    press(piano.el, piano.r.x + col * w, piano.r.y + piano.r.height * (white >= 0 ? 0.85 : 0.35));
    return true;
  }
  const fits = noteButtons().filter((b) => b.pc === midi % 12);
  if (!fits.length) return false;
  const by = (acc) => fits.find((b) => b.acc === acc);
  const shown = fits.length > 1 && /\/exercises\/note(\/|$)/.test(location.pathname) ? accidentalOnPage() : null;
  const { el } = by(shown) || by("natural") || by(prefer) || fits[0];
  const r = el.getBoundingClientRect();
  press(el, r.x + r.width / 2, r.y + r.height / 2);
  return true;
}

/* src/main.js */

function start() {
  if (window.__midiAnswers) return;
  const midi = (window.__midiAnswers = new MidiInput());
  let prefer = "sharp";
  try { prefer = localStorage.getItem("midi-answers.prefer") || prefer; } catch { /* not saved */ }

  // Its own shadow root, so the site's styles and this bar can't affect each other.
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:99999";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
    div{display:flex;gap:6px;align-items:center;font:14px system-ui,sans-serif}
    button{font:inherit;min-height:36px;padding:4px 12px;border-radius:8px;border:1px solid #777;background:#222;color:#fff;cursor:pointer}
    .go{background:#ffe08a;color:#111;border-color:#ffe08a;font-weight:600}.ok{color:#8fe39b}
    span{color:#ccc}button:focus-visible{outline:2px solid #fff;outline-offset:2px}</style>
    <div><button id="s"></button><button id="p"></button><span id="n" role="status"></span></div>`;
  const [status, spelling, note] = ["s", "p", "n"].map((id) => root.getElementById(id));
  document.body.append(host);

  const words = { connecting: "Connecting…", denied: "MIDI is blocked", insecure: "MIDI unavailable", unsupported: "No MIDI in this browser", "no-device": "Plug in a keyboard", error: "Try connecting again", prompt: "Connect keyboard" };
  function draw() {
    status.textContent = midi.status === "connected" ? midi.devices.join(", ") : words[midi.status];
    status.className = midi.status === "connected" ? "ok" : ["prompt", "error"].includes(midi.status) ? "go" : "";
    spelling.textContent = prefer === "sharp" ? "Black keys: ♯" : "Black keys: ♭";
    spelling.hidden = supported() !== "names";
    note.textContent = midi.status === "denied" ? "Allow MIDI in the site settings beside the address, then reload." : midi.status === "error" ? midi.error : "";
  }
  status.onclick = () => midi.connect();
  spelling.onclick = () => {
    prefer = prefer === "sharp" ? "flat" : "sharp";
    try { localStorage.setItem("midi-answers.prefer", prefer); } catch { /* not saved */ }
    draw();
  };
  midi.addEventListener("connection", draw);
  midi.addEventListener("noteon", (e) => {
    draw();
    if (!answer(e.detail.note, prefer)) note.textContent = "This exercise can't be answered from the keyboard yet.";
  });
  draw();
  setTimeout(draw, 1000); // the exercise draws itself after the page loads
  midi.start();
}

if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
