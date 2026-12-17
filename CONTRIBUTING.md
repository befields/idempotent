# Contributing to Idempotent

Thanks for helping. Small pull requests are easiest to review: one idea per pull request.

## Good ways to help

- New puzzles for a world
- More simulated modules
- Easy-mode wording
- Music for a new world

## Build and test

Edit `src/`, then run `node tools/build.mjs`; `npm ci && npm test` runs the headless tests. Test groups and the repo layout are in [`docs/development.md`](docs/development.md).

## Two editions

The build writes both editions; never edit `idempotent.html` or `idempotent-open.html` by hand. Both editions must keep working: the Red Hat edition shows the official logos, the general one shows none.

## House rules

- One offline file. No network calls, no tracking, no external scripts.
- Every fact is checked against the official documentation. Add the page you checked to the pull request.
- Original art, music, levels and ideas only. No characters, art or levels from other games, and nothing generated from someone else's work.
- Keyboard, touch, light and dark modes, and Pause motion must keep working.
- Official logos and fonts are used unaltered.

## Found a bug?

[Open an issue](https://github.com/befields/idempotent/issues) with what you did, what you expected and what happened, plus your browser and which edition (`idempotent.html` or `idempotent-open.html`). A screenshot helps.

## Licence

By sending a pull request you agree that your contribution is licensed under the Apache License 2.0, the same as the rest of this repository (see `LICENSE`).
