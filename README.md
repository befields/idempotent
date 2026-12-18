<div align="center">

<img src="docs/screenshots/title.webp" alt="Idempotent title screen, Red Hat edition: a lamp-lit model data center on a table behind the Red Hat Ansible Automation Platform logo, the one-line pitch, You'll learn in three lines, the Play, How to play, Look, Settings and Scores buttons and the Easy and Expert switch" width="800">

# Idempotent

**Bring a fleet of servers to its desired state with a short Ansible play. Then run it again: if nothing changes, you win the gold.**

[![Play in your browser](https://img.shields.io/badge/play-in_your_browser-ee0000)](https://befields.github.io/arcade-remix/#play=idempotent)
[![Licence: Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-blue)](LICENSE)
[![One HTML file](https://img.shields.io/badge/one-HTML_file-555)](idempotent.html)
[![Works offline](https://img.shields.io/badge/works-offline-2e7d32)](#run-build-test)

### [▶ Play now](https://befields.github.io/arcade-remix/#play=idempotent)

</div>

## What it is

A puzzle game about Ansible. Snap module tiles into a play, press **Run**, and watch every server go green (**ok**), amber (**changed**) or red (**failed**). Then the play runs again, and if that second run changes nothing (`changed=0`), the gold star is yours. That's idempotency, and `shell` will try very hard to talk you out of it.

## What you'll learn

- Why a good Ansible play changes nothing the second time it runs, and why a shell command can’t promise that.
- How to read a PLAY RECAP: ok, changed, failed and unreachable.
- Modules, handlers, host groups, and job templates in Ansible Automation Platform.
- **World 1, The Workbench:** Read ok, changed and failed, and a PLAY RECAP. · Choose a module over shell, so the second run changes nothing. · Put tasks in an order where each has what it needs.
- **World 2, The Data Hall:** Aim a play at a group with its hosts: pattern. · Write one task for two groups with group_vars. · Restart a service only when its config changed, with a handler.
- **World 3, The Control Room:** Fill in a job template in Ansible Automation Platform. · Narrow a job with Limit, and dry-run it with Check. · Let a schedule put drift right.

Every rule the game simulates and every fact card it shows has its source in [`docs/facts.md`](docs/facts.md).

## How to play

| Do this | Keyboard | Mouse or touch | Gamepad |
| --- | --- | --- | --- |
| Add a module to the play | 1–5 | Tap or drag a module tile | A on a module |
| Change a setting | Tab, Enter, then ↑ ↓ and Enter | Tap the setting (▾), pick a value | D-pad, A |
| Run the play | R | Run | Y |
| Menu | Esc | ☰, top right | B or Start |
| Light or dark, Pause motion | L, M | Buttons, top right | |
| Sound effects, music | O, Shift+O | Buttons, top right | |

**The goal:** up to three stars per puzzle: every host matches the desired state, in par tasks or fewer, and the second run changes nothing. Fifteen puzzles in three worlds, each ending in a short check. **Easy** (the default) starts every play almost done, in plain words; **Expert** starts from an empty play. Worlds, booth mode and the details: [`docs/playing.md`](docs/playing.md).

**Demo:** leave the title alone for 20 seconds and the game plays itself for about 35 seconds: it builds *One line of config* and runs it twice for the gold, then does the same with *Restart only on change*, then the title comes back. Any key, click, tap or gamepad button ends it (that press does nothing else). It saves nothing, makes no sound, and never starts by itself with reduced motion on (your system's setting, or Pause motion) or in booth mode. `idempotent.html?demo=1` starts it after about 2 seconds and loops it; `&label=0` hides the DEMO label.

## Screenshots

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/gameplay.webp" alt="A World 2 puzzle in the data hall: the desired state and group_vars on the left, four web servers in the fleet, and on the right the play with a lineinfile task, the Your job box and the play as Ansible YAML"><br><sub>Build a play from real modules</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/learning.webp" alt="The card after the first puzzle: two stars, the second run changed 4 things because task 1 is a shell command, use the dnf module with state: present, and three fact cards with links to the docs"><br><sub>Every run says what happened, and why</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/results.webp" alt="World 1's end screen: The Workbench done, the check 3 of 3 right first time, three You can now lines, nothing missed, links to go deeper and the next world"><br><sub>The end screen: what you can now do</sub></td>
  </tr>
</table>

## Editions

The Red Hat edition (`idempotent.html`) shows the official Red Hat and Ansible Automation Platform logos; the general edition (`idempotent-open.html`) has none. The facts that name Red Hat products stay in both.

## Run, build, test

Open `idempotent.html` in a browser to play: no install, no network, no account. To change it, edit `src/` and rebuild:

```bash
node tools/build.mjs     # src/ → idempotent.html and idempotent-open.html
npm ci && npm test       # every test group in headless Chrome
tools/install-linux.sh   # ~/Games/Idempotent plus Idempotent and Idempotent Booth launchers
```

Test groups, how it's made and the repo layout: [`docs/development.md`](docs/development.md). To help, read [`CONTRIBUTING.md`](CONTRIBUTING.md); to report a security problem, see [`SECURITY.md`](SECURITY.md).

## Part of the Arcade Remix

One of the games in the [Red Hat Arcade Remix](https://befields.github.io/arcade-remix/): small open source games about Red Hat and open source tech that you play in the browser.

## Credits and license

Created by Benny Fields, with the help of AI tools.

Apache License 2.0 for the code and original content (see [`LICENSE`](LICENSE)). The game code, the interface and the music (synthesized in the browser) are original work made for this game; the QR encoder is carried over from Gatekeeper: Lumen Bay, another Arcade Remix game. These keep their own terms (details in [`NOTICE.md`](NOTICE.md)):

- the official Red Hat and Red Hat Ansible Automation Platform logos (Red Hat trademarks), in the Red Hat edition only;
- the Red Hat Display and Red Hat Text fonts (SIL Open Font License 1.1, see `licenses/`);
- the six background paintings in `src/art/`, made with Magnific (see "Art" in `NOTICE.md`).
