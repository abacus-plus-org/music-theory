# Music Theory

**Start with [`addon/`](addon/):** it lets you answer musictheory.net's own exercises on a MIDI keyboard. It presses that site's buttons for you and contains none of its code. Install steps are in `addon/index.html`. After editing `input/` or `addon/src/`, run `python3 addon/build.py`. On Linux machines that need the MIDI bridge, start it with `--allow-origin https://www.musictheory.net`.

The rest of this README covers the earlier standalone app.

A music theory curriculum you answer by playing. The first unit teaches the treble staff from middle C to top G, on a MIDI keyboard or the on-screen keys.

Each step has four parts: **Learn** (short pages, each answered by playing), **Practice** (asks more often for the notes you miss), **Play a tune** (the new notes in real music) and **Check** (11 of 12 opens the next step). A short review comes back two days after a passed check, then at longer gaps.

## Run it

Python 3 is the only requirement.

- **Linux:** `python3 serve.py`
- **Windows:** `py serve.py`

It opens `http://localhost:8000/`. Use Chrome, Edge or Firefox. Opening `index.html` directly won't work.

**Android phone:** browsers allow MIDI only on `https` or `localhost`, so your computer's `http://192.168...` address won't work. Either:

- turn on GitHub Pages for this repository and open the `https` address in Chrome, or
- connect the phone by USB with debugging on, run `adb reverse tcp:8000 tcp:8000`, and open `http://localhost:8000/` on the phone. The keyboard needs the phone's USB port, so use wireless debugging for this.

**Linux without the ALSA sequencer:** if the browser can't open MIDI, run `python3 tools/midi-bridge.py` as well, then connect again.

## Playtesting

Settings shows the connected keyboard and the last keys pressed. **Copy report** copies scores, answer times and connection details. Progress stays in each browser, so each device has its own.

Things to watch on each keyboard:

1. Does the name appear without a reload, including after unplugging and replugging?
2. Does it still respond after switching to another app and back?
3. Are the octaves right? If not, does the octave message make sense?
4. Any lag, stuck notes or double notes?

## Layout

| Folder | What's in it |
|---|---|
| `input/` | MIDI connection and recovery (`midi.js`), message parsing, the Linux bridge client. Knows nothing about screens, so other apps can use it. |
| `theory/` | Note names, answer judging, what to ask next, review timing |
| `curriculum/` | Lessons, tunes and passing scores, as data |
| `app/` | Screens, staff drawing, on-screen keys, sound, saved progress |
| `data/` | Known MIDI keyboards, from `abacus-plus-org/piano` |
| `tools/` | Linux MIDI bridge |
| `docs/` | [Coverage plan](docs/coverage.md) |

## Tests

- `npm test`: logic, curriculum rules and bridge security. Needs Node 20 or later and Python 3.
- `npm run test:browser`: plays through the app with a simulated keyboard. Needs Playwright (see the top of `tests/browser.mjs`).

The curriculum test fails if a lesson or tune uses a note before it is taught, or if a bar doesn't add up.

## Credits

Music symbols are outlines from Bravura, © Steinberg, under the SIL Open Font License (`app/glyphs-LICENSE.txt`). The tunes are in the public domain.
