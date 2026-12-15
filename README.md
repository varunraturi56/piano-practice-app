# Piano practice app

A personal web app for learning songs on a digital piano. It shows falling notes over a keyboard, listens to the piano through Web MIDI, and waits until the right keys are pressed.

It runs in Chrome on Android and on desktop. Song files stay on the device.

## Run it

```bash
npm install
npm run dev
npm test
npm run build
```

## Docs

- Design: `docs/superpowers/specs/2026-12-14-piano-practice-app-design.md`
- Build plan: `docs/superpowers/plans/2026-12-14-piano-practice-app.md`
- Look: `docs/mockups/practice-screen-night-stage.html`

## Credits

Instrument sounds in `public/sounds/` come from the FluidR3 GM SoundFont by Frank Wen, used under the [Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/) licence. The per-note files were prepared by the [midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts) project. One key in three is included and the app shifts the pitch for the keys in between.
