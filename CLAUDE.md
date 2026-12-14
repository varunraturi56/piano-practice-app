# Piano practice app

Personal web app. Falling notes, Web MIDI input from a Roland FP-10, wait mode.

- Design: `docs/superpowers/specs/2026-12-14-piano-practice-app-design.md`
- Build plan: `docs/superpowers/plans/2026-12-14-piano-practice-app.md`
- Chosen look: Night Stage, `docs/mockups/practice-screen-night-stage.html`

## Commands

- `npm run dev` for the local server
- `npm test` for Vitest
- `npm run build` for a type check and a production build

## Rules for this repo

- Target is Chrome on Android, landscape, 915 x 412 first. The Mac is for building and testing only.
- No backend. Song files never leave the device and are never committed.
- Permissive licences only (MIT, BSD, Apache). No code from Midiano or Sightread.
- The sustain pedal is ignored. The app sends no pedal messages.
- TypeScript files in snake_case, identifiers in camelCase, folders in kebab-case.
- Vite `base` is `/piano-practice-app/`. Pushing to `main` publishes to GitHub Pages.
- Commits use the GitHub noreply address, because the repository is public.
- Vault project page: not created yet.
