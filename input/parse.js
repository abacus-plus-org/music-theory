// Turns raw MIDI bytes into note events. Keeps running status per device.
export function createParser() {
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
