// Plain words for each MIDI connection state.
export function connectionText({ status, devices, error }) {
  const ua = navigator.userAgent, apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return {
    connected: [devices.join(", ")],
    "no-device": ["Plug in a keyboard", "It connects by itself. On Windows, close other music apps if it doesn't appear."],
    connecting: ["Connecting…", "Choose Allow if the browser asks."],
    denied: ["MIDI is blocked", "Allow MIDI in the site settings beside the address, then reload."],
    insecure: ["No MIDI here", "MIDI needs an https address or localhost."],
    unsupported: ["On-screen keys", apple ? "iPhone and iPad browsers can't use MIDI. The on-screen keys work." : "This browser can't use MIDI. Try Chrome, Edge or Firefox."],
    error: ["Try connecting again", error],
    prompt: ["Connect MIDI"],
  }[status];
}
