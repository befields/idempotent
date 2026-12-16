# Idempotent

A Red Hat puzzle game about Ansible automation. A fleet of servers has to reach a **desired state**. You build a short Ansible play from module tiles and press **Run**. Every server lights up green (**ok**, already right), amber (**changed**, fixed) or red (**failed**, out of the play). If the whole fleet is right, the play runs a second time. If that second run changes nothing (`changed=0`), you win the gold star. That is idempotency.

One HTML file, fully offline: open `idempotent.html` in Chrome, Firefox, Edge or Safari. No install, no network, no account.

![Idempotent icon](icon/idempotent-512.png)

## How to play

1. Read the **desired state**: what every server must look like.
2. **Tap a module** (or drag it into your play) to add a task. Tasks run in the order you write them.
3. **Tap a setting to change it.** Every setting in a task (`name:`, `state:`, `enabled:`…) is a list of choices, marked with ▾. Tapping it opens a picker that shows every value; pick one.
4. Press **Run** and watch the run output and the real `PLAY RECAP`.
5. Earn up to three stars: every host matches the desired state; in par tasks or fewer; the second run changes nothing.

### Easy and Expert

**Easy** is the default, made for people who have never used Ansible:

- a 30-second **warm-up** where the play is ready and you just press Run twice;
- every play **starts almost done**, and a **Your job** box says the one thing to fix or add;
- **plain words**: tiles read *Install or remove a package* with `dnf` underneath, tasks get a plain title, and the picker explains every value (`present`: install it, `enabled: true`: start at boot);
- **fewer choices**: only the tiles and values that puzzle needs;
- **Show me** after two misses: it fixes the next thing and says why, at the cost of the middle star (never the gold);
- in World 3 the fields the puzzle isn't about are filled in already.

**Expert** is every puzzle from an empty play, with module names only. Switch on the title card or in Settings; the current puzzle restarts in the new mode. Booth mode always uses Easy.

The modules are real `ansible.builtin` modules: `dnf`, `service`, `lineinfile`, `user`, and `shell`, the tempting shortcut. Shell gets the job done but reports changed on every run, so it never earns the gold. So does `service` with `state: restarted`. **Show the YAML** shows your play as real Ansible YAML while you build it.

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

Touch works throughout: every button is at least 44 px, and a phone held upright gets a Run bar fixed at the bottom of the screen.

## Worlds and looks

**World 1, The Workbench:** five puzzles on one group of web servers. *First play* (install a package; one server already has it), *Up and running* (order matters), *Start at boot* (one task, two settings), *One line of config* (lineinfile, and why restarted breaks the gold), and the boss *The whole bench* (six different servers, remove telnet, add a user).

**World 2, The Data Hall:** web and database groups. *Pick your hosts* (the play's `hosts:` pattern), *One play, two apps* (group variables like `{{ app_pkg }}`), *Restart only on change* (a handler, notified only when the config changed), *Both tiers up*, and the boss *The whole hall* (six hosts, one of them down and reported as unreachable).

**World 3, The Control Room:** the World 2 play is now `site.yml` in a Git project, run from Ansible Automation Platform. Instead of writing tasks you fill in a **job template** (inventory, project, playbook, credential, job type, limit, schedule) and press **Launch**. *Your first job template*, *Tonight: web only* (Limit), *Dry run first* (job type Check), *Drift happens* (a schedule fixes hand-made changes), and the boss *Lights-out operations* (twelve hosts and three waves of drift through the night). Wrong choices fail the way they would for real: no credential means every host is unreachable, the staging inventory leaves your fleet untouched, `ping.yml` changes nothing.

Each world opens when the previous boss has a star. **Settings → Open every world and puzzle** opens them all for a demo.

**Music:** each world has its own calm, synthesized piece: *Lamplight* for the Workbench, *Cold Aisle* (echoing, night-time) for the Data Hall and *Dusk Shift* (soft electric piano and brushed hats) for the Control Room.

**Look:** the game is painted, not pixel art. It has three places to play in, each with a night and a day version: the **Workbench** (a lamp-lit model data center on a table), the **Data hall** and the **Control room**. Each world uses its own place, and the **Look** button lets you play any world in any of them.

## Booth mode

Open with `?booth` (`idempotent.html?booth`), or turn it on in the staff menu. It stays on until it's turned off.

- **Attract screen:** "Touch to play", swapping with today's top 10.
- **A three-puzzle run** (puzzles 1, 2 and 4) with a relaxed 75-second clock each. When the clock runs out, your play runs as it is.
- **Today's top 10:** 3-letter initials only, typed on an on-screen keyboard.
- **Resets itself:** after 50 seconds idle a countdown appears; at 60 seconds it goes back to the start.
- **Locked down:** visitors can't change the theme, sound or motion. Fact cards show a QR code instead of a link, so the kiosk never leaves the game.
- **Staff menu:** press Ctrl+Alt+S, or hold the top-left corner for 3 seconds. A 4-digit PIN guards it: you set it the first time, and three wrong tries lock it for a minute. The PIN is a deterrent for curious visitors, not real security: it's a salted hash in the browser's local storage. From the staff menu you can leave booth mode, export or clear today's scores, switch light or dark, and change the look.

```bash
google-chrome --kiosk --app="file://$HOME/Games/Idempotent/idempotent.html?booth"
```

## Facts

Every rule the game simulates and every fact card it shows was checked against the official docs (Red Hat Ansible Automation Platform 2.7 on docs.redhat.com, and the `ansible.builtin` module docs). Each one is listed with its link in [`docs/facts.md`](docs/facts.md). The security review is [`docs/security.md`](docs/security.md), and the notices for the Red Hat fonts, logos and art are in [`NOTICE.md`](NOTICE.md).

## Build, test, install

```bash
node tools/build.mjs        # src/ → idempotent.html and idempotent-open.html (fonts, art, logos and code inlined)
npm ci && npm test          # eight headless Chrome groups, two at a time, about three minutes
tools/install-linux.sh      # ~/Games/Idempotent plus Idempotent and Idempotent Booth launchers
```

Edit `src/` and rebuild; don't edit `idempotent.html` by hand.

The build writes two editions. `idempotent.html` is the Red Hat edition, with the Red Hat and Ansible Automation Platform logos. `idempotent-open.html` is the general edition: the same game and facts with no logos. The tests need Google Chrome at `/usr/bin/google-chrome` (or set `CHROME_PATH`) and `qrencode` for the QR check. Test groups: `rules`, `worlds`, `easy`, `ui`, `sizes-dark`, `sizes-light`, `booth`, `offline` (`node tests/run-all.cjs rules ui` runs only some).

## Licence

Apache License 2.0 for the code and original content (see `LICENSE`); the exceptions are listed in `NOTICE.md`. To help, see `CONTRIBUTING.md`.
