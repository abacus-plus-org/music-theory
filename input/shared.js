// One MIDI connection for the whole page, however many exercises are on it.
import { MidiInput } from "./midi.js";
let midi = null;
export function sharedMidi() {
  if (!midi) { midi = new MidiInput(); midi.start(); }
  return midi;
}
