<div align="center">

<img src="docs/screenshots/title.webp" alt="Idempotent title screen: a lamp-lit model data center on a table, with the Play, How to play, Look, Settings and Scores buttons and the Easy and Expert switch" width="800">

<h1><img src="icon/idempotent-512.png" alt="" width="40" align="center"> Idempotent</h1>

**Bring a fleet of servers to its desired state with a short Ansible play. Then run it again: if nothing changes, you win the gold.**

[![Play in your browser](https://img.shields.io/badge/play-in%20your%20browser-ee0000)](https://befields.github.io/arcade-remix/#play=idempotent)
[![Licence: Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-blue)](LICENSE)
[![One HTML file](https://img.shields.io/badge/one-HTML%20file-5e40be)](#run-it-build-it-test-it)
[![Works offline](https://img.shields.io/badge/works-offline-2e7d32)](#run-it-build-it-test-it)
[![CI](https://github.com/befields/idempotent/actions/workflows/ci.yml/badge.svg)](https://github.com/befields/idempotent/actions/workflows/ci.yml)
[![CodeQL](https://github.com/befields/idempotent/actions/workflows/codeql.yml/badge.svg)](https://github.com/befields/idempotent/actions/workflows/codeql.yml)
[![Security](https://github.com/befields/idempotent/actions/workflows/security.yml/badge.svg)](https://github.com/befields/idempotent/actions/workflows/security.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/befields/idempotent/badge)](https://scorecard.dev/viewer/?uri=github.com/befields/idempotent)

### [▶ Play now](https://befields.github.io/arcade-remix/#play=idempotent)

</div>

## What it is

A Red Hat puzzle game about Ansible automation. A fleet of servers has to reach a **desired state**. You build a short Ansible play from module tiles and press **Run**. Every server lights up green (**ok**, already right), amber (**changed**, fixed) or red (**failed**, out of the play). If the whole fleet is right, the play runs a second time. If that second run changes nothing (`changed=0`), you win the gold star. That is idempotency.

One HTML file, fully offline: open `idempotent.html` in Chrome, Firefox, Edge or Safari. No install, no network, no account. A sitting takes about 5 to 15 minutes.

## 🎓 What you'll learn

The title screen says it in three lines:

- Why a good Ansible play changes nothing the second time it runs, and why a shell command can’t promise that.
- How to read a PLAY RECAP: ok, changed, failed and unreachable.
- Modules, handlers, host groups, and job templates in Ansible Automation Platform.

Each world card lists its objectives, and each puzzle card says in one line what that puzzle teaches:

- **World 1, The Workbench:** Read ok, changed and failed, and a PLAY RECAP. · Choose a module over shell, so the second run changes nothing. · Put tasks in an order where each has what it needs.
- **World 2, The Data Hall:** Aim a play at a group with its hosts: pattern. · Write one task for two groups with group_vars. · Restart a service only when its config changed, with a handler.
- **World 3, The Control Room:** Fill in a job template in Ansible Automation Platform. · Narrow a job with Limit, and dry-run it with Check. · Let a schedule put drift right.

The modules are the real `ansible.builtin` modules `dnf`, `service`, `lineinfile`, `user` and `shell`. Win or lose, every puzzle ends on its fact cards with links to the docs. Each world ends with a three-question check (booth mode: a two-question quick check), and then an end screen: what you can now do, every miss with the right answer and why, and where to go deeper. Quitting from the menu shows the same end screen. A question you miss comes back before the check ends, and a mistake you made in a puzzle brings its question into the next check.

## 🎮 How to play

1. Read the **desired state**: what every server must look like.
2. **Tap a module** (or drag it into your play) to add a task. Tasks run in the order you write them.
3. **Tap a setting to change it.** Every setting in a task (`name:`, `state:`, `enabled:`…) is a list of choices, marked with ▾. Tapping it opens a picker that shows every value; pick one.
4. Press **Run** and watch the run output and the real `PLAY RECAP`.
5. Earn up to three stars: every host matches the desired state; in par tasks or fewer; the second run changes nothing.

### Controls

| Keys | Gamepad | What |
| --- | --- | --- |
| 1–5 | A on a module | Add a module |
| R | Y | Run |
| Tab, Enter | D-pad, A | Move between settings; Enter opens the picker |
| ↑ ↓, Enter | D-pad, A | Pick a value in the open picker |
| Esc | B or Start | Menu |
| L | | Light or dark |
| M | | Pause motion (also follows the system's reduced-motion setting) |
| O, Shift+O | | Sound effects, music |

Touch and mouse work throughout: every button is at least 44 px, and a phone held upright gets a Run bar fixed at the bottom of the screen.

### Easy and Expert

**Easy** is the default, made for people who have never used Ansible:

- a 30-second **warm-up** where the play is ready and you just press Run twice;
- every play **starts almost done**, and a **Your job** box says what is wrong, not how to fix it: which module, setting or field is still your call;
- the key mistake is kept: *First play* and *One line of config* start with a `shell` task, so you see the second run change things again, read why, and swap in the module;
- **plain words**: tiles read *Install or remove a package* with `dnf` underneath, tasks get a plain title, and the picker explains every value (`present`: install it, `enabled: true`: start at boot);
- **fewer choices**: only the tiles and values that puzzle needs;
- **Show me** after two misses: it fixes the next thing and says why, at the cost of the middle star (never the gold);
- in World 3 the fields the puzzle isn't about are filled in already.

**Expert** is every puzzle from an empty play, with module names only. Switch on the title card or in Settings; the current puzzle restarts in the new mode. Booth mode always uses Easy.

The modules are real `ansible.builtin` modules: `dnf`, `service`, `lineinfile`, `user`, and `shell`, the tempting shortcut. Shell gets the job done but reports changed on every run, so it never earns the gold. So does `service` with `state: restarted`. The **YAML panel** is open by default (booth mode too) and shows your play as real Ansible YAML while you build it, with the line you just changed highlighted.

**Mistakes teach.** Every run ends on a card that stays until you move on: what went wrong and why, naming the task (*Task 1, shell: dnf -y install nginx, reported changed on 4 hosts again… Use the dnf module with state: present*), then the fact cards with doc links, win or lose.

### Worlds

**World 1, The Workbench:** five puzzles on one group of web servers. *First play* (install a package; one server already has it), *Up and running* (order matters), *Start at boot* (one task, two settings), *One line of config* (lineinfile, and why restarted breaks the gold), and the boss *The whole bench* (six different servers, remove telnet, add a user).

**World 2, The Data Hall:** web and database groups. *Pick your hosts* (the play's `hosts:` pattern), *One play, two apps* (group variables like `{{ app_pkg }}`), *Restart only on change* (a handler, notified only when the config changed), *Both tiers up*, and the boss *The whole hall* (six hosts, one of them down and reported as unreachable).

**World 3, The Control Room:** the World 2 play is now `site.yml` in a Git project, run from Ansible Automation Platform. Instead of writing tasks you fill in a **job template** (inventory, project, playbook, credential, job type, limit, schedule) and press **Launch**. *Your first job template*, *Tonight: web only* (Limit), *Dry run first* (job type Check; on a server without the package yet, the dry run shows the later task failing, as real check mode does), *Drift happens* (a schedule fixes hand-made changes), and the boss *Lights-out operations* (twelve hosts and three waves of drift through the night). Wrong choices fail the way they would for real: no credential means every host is unreachable, the staging inventory leaves your fleet untouched, `ping.yml` changes nothing.

Each world opens when the previous boss has a star. **Settings → Open every world and puzzle** opens them all for a demo.

### Looks and music

**Look:** the game is painted, not pixel art. It has three places to play in, each with a night and a day version: the **Workbench** (a lamp-lit model data center on a table), the **Data hall** and the **Control room**. Each world uses its own place, and the **Look** button lets you play any world in any of them.

**Music:** each world has its own calm, synthesized piece: *Lamplight* for the Workbench, *Cold Aisle* (echoing, night-time) for the Data Hall and *Dusk Shift* (soft electric piano and brushed hats) for the Control Room.

## 📸 Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/warm-up.webp" alt="The warm-up puzzle in World 1: the desired state (nginx installed on every host) on the left, the ready-made play on the right, and a How it works card explaining green ok, amber changed and the second run"></td>
    <td width="50%"><img src="docs/screenshots/worlds.webp" alt="The Worlds screen: The Workbench, The Data Hall and The Control Room, the last two still locked"></td>
  </tr>
  <tr>
    <td align="center">Warm-up: the play is ready, press Run</td>
    <td align="center">Three worlds, each opened by the previous boss</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/title.webp" alt="Title screen of the Red Hat edition, with the Red Hat and Ansible Automation Platform logos"></td>
    <td width="50%"><img src="docs/screenshots/title-general-edition.webp" alt="Title screen of the general edition, the same game with no logos"></td>
  </tr>
  <tr>
    <td align="center">Red Hat edition</td>
    <td align="center">General edition</td>
  </tr>
</table>

## Two editions

The build writes two editions from the same source:

| File | Edition | What's different |
| --- | --- | --- |
| `idempotent.html` | Red Hat edition | Shows the official Red Hat and Ansible Automation Platform logos. |
| `idempotent-open.html` | General edition | The same game and facts with no logos and no Red Hat wording in the game's own branding. Facts that name Red Hat products stay. |

## 🏟️ Booth mode

Open with `?booth` (`idempotent.html?booth`), or turn it on in the staff menu. It stays on until it's turned off.

- **Attract screen:** "Touch to play", swapping with today's top 10.
- **A three-puzzle run** (puzzles 1, 2 and 4) with a relaxed 75-second clock each. When the clock runs out, your play runs as it is. Puzzles 1 and 4 start with a `shell` task, so every visitor meets the key mistake.
- **A quick check and an end screen:** two questions (plus one for a mistake made in the run; a missed question comes back once), then what you can now do, your misses with the right answers, and a QR code to the docs.
- **Today's top 10:** 3-letter initials only, typed on an on-screen keyboard.
- **Resets itself:** after 50 seconds idle a countdown appears; at 60 seconds it goes back to the start.
- **Locked down:** visitors can't change the theme, sound or motion. Fact cards show a QR code instead of a link, so the kiosk never leaves the game.
- **Staff menu:** press Ctrl+Alt+S, or hold the top-left corner for 3 seconds. A 4-digit PIN guards it: you set it the first time, and three wrong tries lock it for a minute. The PIN is a deterrent for curious visitors, not real security: it's a salted hash in the browser's local storage. From the staff menu you can leave booth mode, export or clear today's scores, switch light or dark, and change the look.

```bash
google-chrome --kiosk --app="file://$HOME/Games/Idempotent/idempotent.html?booth"
```

## Run it, build it, test it

To play, open `idempotent.html` (or `idempotent-open.html`) in a browser. Nothing else is needed.

```bash
node tools/build.mjs        # src/ → idempotent.html and idempotent-open.html (fonts, art, logos and code inlined)
npm ci && npm test          # nine headless Chrome groups, two at a time, about four minutes
tools/install-linux.sh      # ~/Games/Idempotent plus Idempotent and Idempotent Booth launchers
```

Edit `src/` and rebuild; don't edit `idempotent.html` by hand.

The tests need Google Chrome at `/usr/bin/google-chrome` (or set `CHROME_PATH`) and `qrencode` for the QR check. Test groups: `rules`, `worlds`, `easy`, `ui`, `sizes-dark`, `sizes-light`, `booth`, `offline`, `learning` (`node tests/run-all.cjs rules ui` runs only some). `learning` checks the Arcade learning standard: the objectives, the key mistake in Easy and booth mode, that on-screen prompts alone don't win, that misses come back, honest check mode, and the end screen after a loss or a quit.

CI runs everything on every pull request and every push to main, on GitHub-hosted runners: it rebuilds both editions from `src/` and checks the committed `idempotent.html` and `idempotent-open.html` match, runs all nine test groups in headless Chrome (one job per group, with `qrencode` for the QR check), and runs the security scans (CodeQL, dependency review and a gitleaks secret scan; an OWASP ZAP baseline scan of the game runs on pushes to main and weekly). See [`SECURITY.md`](SECURITY.md) to report a problem.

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
tests/            headless Chrome test groups and run-all.cjs
.github/          CI and security workflows, Dependabot settings
.zap/             OWASP ZAP baseline rules
docs/
  facts.md        every simulated rule and fact card, with its source link
  security.md     the security review
  screenshots/    images for this README
icon/             game icon (SVG and 512 px PNG)
licenses/         Red Hat fonts licence (OFL)
```

### Facts

Every rule the game simulates and every fact card it shows was checked against the official docs (Red Hat Ansible Automation Platform 2.7 on docs.redhat.com, and the `ansible.builtin` module docs). Each one is listed with its link in [`docs/facts.md`](docs/facts.md). The security review is [`docs/security.md`](docs/security.md), and the notices for the Red Hat fonts, logos and art are in [`NOTICE.md`](NOTICE.md).

## 🤝 Contribute

Contributions are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first: small pull requests, one idea each, every fact checked against the official docs, and both editions kept working.

**Help wanted:**

- New puzzles for a world
- More simulated modules
- Easy-mode wording
- Music for a new world

**Found a bug?** Open an issue on GitHub with what you did, what you expected and what happened, plus your browser and which edition (`idempotent.html` or `idempotent-open.html`). A screenshot helps.

## Part of the Red Hat Arcade Remix

Idempotent is one of the games in the [Red Hat Arcade Remix](https://befields.github.io/arcade-remix/), a collection of small games that run in the browser. The arcade's source is at [github.com/befields/arcade-remix](https://github.com/befields/arcade-remix).

## Licence and credits

Apache License 2.0 for the code and original content (see [`LICENSE`](LICENSE)); the exceptions are listed in [`NOTICE.md`](NOTICE.md). These are not covered by it and keep their own terms:

- the official Red Hat and Red Hat Ansible Automation Platform logos (Red Hat trademarks);
- the Red Hat fonts (SIL Open Font License 1.1, see `licenses/`);
- the six background paintings in `src/art/`, made with Magnific (see "Art" in `NOTICE.md`).

The game code, the interface and the music (synthesized in the browser) are original work made for this game. The QR encoder is carried over from Benny Fields' Gatekeeper.
