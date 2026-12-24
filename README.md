# Music Theory

Music theory exercises you answer by playing. Runs locally, has no dependencies and no build step, and each exercise can be dropped into any page.

## Run it

Python 3 is the only requirement. `python3 serve.py` on Linux, `py serve.py` on Windows. It opens `http://localhost:8000/`; use Chrome, Edge or Firefox. On Android, use an `https` address such as GitHub Pages, because browsers block MIDI on `http://192.168...`.

If a Linux browser can't open MIDI at all, run `python3 tools/midi-bridge.py` as well.

## Use an exercise in a curriculum page

```html
<script type="module" src="ui/exercise-element.js"></script>
<music-exercise exercise="build-chord" level="2" goal="10" style="height: 520px"></music-exercise>
<script>
  addEventListener("complete", (e) => console.log(e.detail)); // { exercise, asked, right, medianMs }
</script>
```

- `level` stays on one level. Leave it out and the level adapts.
- `goal` ends after that many questions. Leave it out for open practice.
- `answer` fires after every question: `{ exercise, item, level, firstTry, ms }`.
- Set the element's `store` property (`get(id)`, `set(id, progress)`) to save progress somewhere other than this browser.
- Colors follow `--mx-accent`, `--mx-bg`, `--mx-ink` and the others at the top of `ui/exercise-element.css`.

See `examples/embed.html` for a working lesson page.

## Compare ideas while playing

The **Dev** button (or the `` ` `` key) opens a panel that changes behavior live. It keeps two setups: press **A** or **B** to flip between them mid-question, and **N** for the next question. Settings that differ are highlighted. The options and their defaults are in `ui/options.js`. To ship without the panel, delete its line in `index.html`.

## Add an exercise

Add one entry to `exercises/index.js`. It lists its levels and returns a question: what to ask, what to show or play, and which notes answer it. The staff, sound, MIDI, judging, hints, levels and scoring come with it, and the tests pick it up automatically.

## How it's divided

| Folder | Job | Depends on |
|---|---|---|
| `input/` | MIDI connection and recovery | nothing |
| `theory/` | `music.js` spelling, scales, chords, keys; `judge.js` is this the answer?; `adapt.js` what to ask next | nothing |
| `exercises/` | The exercises, as definitions | `theory/` |
| `ui/` | Staff, keys, sound, and the `<music-exercise>` element | all of the above |
| `app.js`, `index.html` | The standalone app: a menu above one element | `ui/`, `exercises/` |

## Skill map

`skills/` holds 139 skills, from first words and counting to 5th grade work, plus 34 real subjects they lead to (`world.json`), each with a link to read more, one JSON file per subject, and a page that shows any skill's chain: what it takes, or what it opens. Each skill lists only what must come directly before it in `needs`; the page works out the rest. The subject buttons narrow the map; a chain that runs through a hidden subject stays joined with a dotted line. `node skills/check.mjs` catches loops, broken links and links that are already implied. `standard` names the Common Core standard a skill lines up with. The links are our own draft and need a teacher's review.

**This child** puts what a child can do in the middle and everything else around it: the farther out, the more has to be learned first. **Everything** shows every link, top to bottom. Neither has levels.

There are no ages or grades. A skill opens for one of two reasons:

- `needs`: what a child must already know. This is the only gate for knowledge, however old or young the child is.
- `body`: what the body must be able to do, in words you can check by looking ("Has a hand that reaches across five white keys"). Only for skills that truly depend on strength, control, reach or size.

The checker rejects ages, and rejects any knowledge skill that waits on a body skill: a child who can't write numbers yet can still learn what they mean.

## Tests

`npm test` checks the theory and that every exercise at every level can be answered (Node 20+). `npm run test:browser` plays them all with a simulated keyboard (needs Playwright). [docs/coverage.md](docs/coverage.md) tracks topics.

Music symbols are outlines from Bravura, © Steinberg, SIL Open Font License (`ui/glyphs-LICENSE.txt`).
