# Security review: Idempotent v2 (Worlds 1–3)

Reviewed 2026-12-14 (v1, World 1; v2 adds Worlds 2–3, the value picker and music per world) against OWASP Top 10:2025 and ASVS 5.0, for a single offline HTML game.

## What the game is

One HTML file (`idempotent.html`, built from `src/` by `tools/build.mjs`). It runs from `file://` or any static host with no server, no account and no network calls. It saves settings, stars and a local top 10 in `localStorage` under the key `idempotent-v1`.

## Findings and controls

| Area | What could go wrong | Control |
| --- | --- | --- |
| A01 Broken access control | A visitor leaves booth mode or wipes the day's scores. | Booth mode hides the settings keys; the staff menu needs a 4-digit PIN (salted, iterated hash in `localStorage`, locked for a minute after 3 wrong tries). This only stops casual tampering on a kiosk: anyone with the device's browser tools can clear storage. Said plainly in the README. |
| A02 Security misconfiguration | The page loads something from the network. | A Content-Security-Policy meta tag: `default-src 'none'`, images and fonts only from `data:` (and `blob:` for the score export), inline script and style only, `base-uri 'none'`, `form-action 'none'`. `tools/build.mjs` refuses to build if `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon` or `EventSource` appear. The `net` test fails on any request that isn't `file:`, `data:` or `blob:`. |
| A03 Software supply chain | A dependency changes the game. | The shipped file has no third-party code. `puppeteer-core` is a dev dependency for the tests only, pinned in `package-lock.json`. |
| A05 Injection (XSS) | Initials or saved data inject markup. | All text goes in through `textContent` or `createTextNode` (the `h()` helper); no `innerHTML` with data. Initials come only from the on-screen A–Z keyboard and are cut to 3 characters. Saved JSON is parsed in a `try` and falls back to defaults. |
| A06 Insecure design | Personal data at a booth. | The top 10 stores only 3-letter initials, a score and a date; the game asks for "no names". Exported JSON contains only those. |
| A07 Authentication failures | The staff PIN is weak. | Accepted for its purpose (a kiosk lock, not a secret). The hash is salted per device and iterated 5,000 times to slow guessing. |
| A08 Integrity failures | A tampered `localStorage` crashes the game. | Every read has a default; bad values are ignored. The new `openAll`, `pickerUsed` and `mode` keys only open puzzles, stop a tip and pick Easy or Expert; an unknown `mode` value means Easy. |
| Value picker and job template (v2) | Option text injects markup. | Every option comes from fixed lists in `src/game.js` and is written with `textContent`; nothing a player types reaches the picker. The simulated job output (SSH errors, staging hosts) is made-up text, never a real host. |
| A09 Logging and alerting | n/a | No server, nothing to log. |
| A10 Exceptional conditions | Audio is blocked or unavailable. | `AudioContext` creation is in a `try`; the game runs silently. |
| Links | Fact-card links open other sites. | `target="_blank" rel="noopener noreferrer"`, and `<meta name="referrer" content="no-referrer">`. In booth mode the links become QR codes, so the kiosk never leaves the game. |

## Not in scope yet

An online leaderboard would be the first network call and would need its own design and security review first.
