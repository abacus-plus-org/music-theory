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
import { createParser } from "./parse.js";
import { connectBridge } from "./bridge.js";

const DEBOUNCE_MS = 200;      // Android fires a burst of statechange events per plug
const POLL_MS = 2000;         // a device can appear without any statechange
const REFRESH_EVERY = 3;      // every third empty poll, replace a possibly stale access
const HIDDEN_REFRESH_MS = 1000; // Android often leaves the access stale after this

export class MidiInput extends EventTarget {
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
