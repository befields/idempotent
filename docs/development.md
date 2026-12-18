# Developing Idempotent

How the game is built, tested and laid out. To play, open `idempotent.html`; the [README](../README.md) has the short version.

## Build and test

To play, open `idempotent.html` (or `idempotent-open.html`) in a browser. Nothing else is needed.

```bash
node tools/build.mjs        # src/ → idempotent.html and idempotent-open.html (fonts, art, logos and code inlined)
npm ci && npm test          # nine headless Chrome groups, two at a time, about four minutes
tools/install-linux.sh      # ~/Games/Idempotent plus Idempotent and Idempotent Booth launchers
```

Edit `src/` and rebuild; don't edit `idempotent.html` by hand.

The tests need Google Chrome at `/usr/bin/google-chrome` (or set `CHROME_PATH`) and `qrencode` for the QR check. Test groups: `rules`, `worlds`, `easy`, `ui`, `sizes-dark`, `sizes-light`, `booth`, `demo`, `offline`, `learning` (`node tests/run-all.cjs rules ui` runs only some). `demo` checks the attract mode: `?demo=1` plays real puzzles to the gold, shows its label, saves nothing and makes no sound, a key or a click only goes back to the title, and the idle demo waits 20 seconds and never starts with Pause motion or reduced motion. `learning` checks the Arcade learning standard: the objectives, the key mistake in Easy and booth mode, that on-screen prompts alone don't win, that misses come back, honest check mode, and the end screen after a loss or a quit.

CI runs everything on every pull request and every push to main, on GitHub-hosted runners: it rebuilds both editions from `src/` and checks the committed `idempotent.html` and `idempotent-open.html` match, runs all ten test groups in headless Chrome (one job per group, with `qrencode` for the QR check), and runs the security scans (CodeQL, dependency review and a gitleaks secret scan; an OWASP ZAP baseline scan of the game runs on pushes to main and weekly). See [`SECURITY.md`](../SECURITY.md) to report a problem.

## README screenshots

`node tools/readme-shots.cjs [out-dir]` captures the four README screenshots (title, gameplay, a run's why card, World 1's end screen) from the built Red Hat edition at 1280 × 800, as PNG files in `shots/` by default. Convert each one with `magick shots/<name>.png -resize 1280x -strip -quality 82 docs/screenshots/<name>.webp`.

## How it's made

Plain HTML, CSS and JavaScript with no framework and no runtime dependencies. `tools/build.mjs` (no dependencies of its own) inlines the fonts, the six paintings, the logos, the QR encoder and the game into one file, and refuses to build if any network API shows up in the output. Music and sound effects are synthesized in the browser with the Web Audio API; progress and settings are kept in the browser's local storage. The tests drive headless Chrome with `puppeteer-core`.

```text
src/
  shell.html      page skeleton with placeholders the build fills in
  game.js         the puzzles, the Ansible simulation, the interface, sound and music
  style.css       layout, light and dark themes
  fonts.css       Red Hat Display and Red Hat Text
  logos.json      official logos (Red Hat edition only)
  qr.js           QR encoder for booth-mode fact cards
  art/            six background paintings (three places, night and day)
tools/
  build.mjs       src/ → idempotent.html and idempotent-open.html
  install-linux.sh
  readme-shots.cjs  captures the README screenshots
tests/            headless Chrome test groups and run-all.cjs
.github/          CI and security workflows, Dependabot settings
.zap/             OWASP ZAP baseline rules
docs/
  facts.md        every simulated rule and fact card, with its source link
  security.md     the security review
  playing.md      the full rules and booth mode
  development.md  this page
  screenshots/    images for the README
icon/             game icon (SVG and 512 px PNG)
licenses/         Red Hat fonts licence (OFL)
```

## Facts

Every rule the game simulates and every fact card it shows was checked against the official docs (Red Hat Ansible Automation Platform 2.7 on docs.redhat.com, and the `ansible.builtin` module docs). Each one is listed with its link in [`docs/facts.md`](facts.md). The security review is [`docs/security.md`](security.md), and the notices for the Red Hat fonts, logos and art are in [`NOTICE.md`](../NOTICE.md).
