# Playing Idempotent

The full rules. The short version is in the [README](../README.md#how-to-play).

## How to play

1. Read the **desired state**: what every server must look like.
2. **Tap a module** (or drag it into your play) to add a task. Tasks run in the order you write them.
3. **Tap a setting to change it.** Every setting in a task (`name:`, `state:`, `enabled:`…) is a list of choices, marked with ▾. Tapping it opens a picker that shows every value; pick one.
4. Press **Run** and watch the run output and the real `PLAY RECAP`.
5. Earn up to three stars: every host matches the desired state; in par tasks or fewer; the second run changes nothing.

## Controls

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

## Easy and Expert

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

## Worlds

**World 1, The Workbench:** five puzzles on one group of web servers. *First play* (install a package; one server already has it), *Up and running* (order matters), *Start at boot* (one task, two settings), *One line of config* (lineinfile, and why restarted breaks the gold), and the boss *The whole bench* (six different servers, remove telnet, add a user).

**World 2, The Data Hall:** web and database groups. *Pick your hosts* (the play's `hosts:` pattern), *One play, two apps* (group variables like `{{ app_pkg }}`), *Restart only on change* (a handler, notified only when the config changed), *Both tiers up*, and the boss *The whole hall* (six hosts, one of them down and reported as unreachable).

**World 3, The Control Room:** the World 2 play is now `site.yml` in a Git project, run from Ansible Automation Platform. Instead of writing tasks you fill in a **job template** (inventory, project, playbook, credential, job type, limit, schedule) and press **Launch**. *Your first job template*, *Tonight: web only* (Limit), *Dry run first* (job type Check; on a server without the package yet, the dry run shows the later task failing, as real check mode does), *Drift happens* (a schedule fixes hand-made changes), and the boss *Lights-out operations* (twelve hosts and three waves of drift through the night). Wrong choices fail the way they would for real: no credential means every host is unreachable, the staging inventory leaves your fleet untouched, `ping.yml` changes nothing.

Each world opens when the previous boss has a star. **Settings → Open every world and puzzle** opens them all for a demo.

## Looks and music

**Look:** the game is painted, not pixel art. It has three places to play in, each with a night and a day version: the **Workbench** (a lamp-lit model data center on a table), the **Data hall** and the **Control room**. Each world uses its own place, and the **Look** button lets you play any world in any of them.

**Music:** each world has its own calm, synthesized piece: *Lamplight* for the Workbench, *Cold Aisle* (echoing, night-time) for the Data Hall and *Dusk Shift* (soft electric piano and brushed hats) for the Control Room.

## How it teaches

The modules are the real `ansible.builtin` modules `dnf`, `service`, `lineinfile`, `user` and `shell`. Win or lose, every puzzle ends on its fact cards with links to the docs. Each world ends with a three-question check (booth mode: a two-question quick check), and then an end screen: what you can now do, every miss with the right answer and why, and where to go deeper. Quitting from the menu shows the same end screen. A question you miss comes back before the check ends, and a mistake you made in a puzzle brings its question into the next check.

## Demo (attract mode)

Leave the title screen alone for 20 seconds and the game plays itself, like an arcade cabinet: a pretend pointer builds two plays the right way (World 1's *One line of config* and World 2's *Restart only on change*, with a handler), runs each twice and earns the gold. Then it goes back to the title. A **DEMO · press any key** label shows while it runs.

- **Any key, click, tap or gamepad button** ends it at once and goes back to the title; that press does nothing else.
- **It saves nothing** (no stars, scores or settings) and makes no sound.
- **It doesn't start by itself** with Pause motion on (or `prefers-reduced-motion`), or in booth mode, which has its own idle screens.
- **`?demo=1`** (`idempotent.html?demo=1`) starts it after about 2 seconds on the title and loops it, for recording or embedding; nothing is saved on that page. Add `&label=0` to hide the label for a clean capture. A key press stops the loop.

## Booth mode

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
