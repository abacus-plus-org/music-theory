import { MidiInput } from "../../input/midi.js";
import { answer, supported } from "./answer.js";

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
