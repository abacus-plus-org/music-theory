// Fallback for Linux machines whose kernel has no ALSA sequencer: Web MIDI fails
// there, so tools/midi-bridge.py reads the keyboard and sends it over a local
// WebSocket. Returns an object shaped like a MIDIAccess.
export function connectBridge({ url = "ws://127.0.0.1:8788", timeout = 1000, onClose } = {}) {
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
