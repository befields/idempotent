#!/usr/bin/env bash
# Copy Idempotent to ~/Games/Idempotent and add it to the app launcher (Linux, freedesktop launchers).
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
dest="$HOME/Games/Idempotent"
apps="$HOME/.local/share/applications"
icons="$HOME/.local/share/icons/hicolor"
mkdir -p "$dest" "$apps" "$icons/scalable/apps" "$icons/512x512/apps"
install -m 644 "$here/idempotent.html" "$dest/idempotent.html"
install -m 644 "$here/icon/idempotent.svg" "$icons/scalable/apps/idempotent-game.svg"
install -m 644 "$here/icon/idempotent-512.png" "$icons/512x512/apps/idempotent-game.png"
browser="$(command -v google-chrome || command -v chromium || command -v chromium-browser || true)"
if [ -n "$browser" ]; then exec_line="$browser --app=file://$dest/idempotent.html --start-maximized"; else exec_line="xdg-open $dest/idempotent.html"; fi
cat > "$apps/idempotent-game.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Idempotent
GenericName=Ansible automation puzzle game
Comment=A Red Hat puzzle game: bring a fleet to its desired state with an Ansible play, then run it again and change nothing
Exec=$exec_line
Icon=idempotent-game
Terminal=false
Categories=Game;LogicGame;
Keywords=game;puzzle;Ansible;automation;Red Hat;idempotent;
DESKTOP
cat > "$apps/idempotent-booth.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Idempotent Booth
GenericName=Idempotent in booth mode
Comment=Full-screen booth mode for events: attract screen, today's top 10, idle reset. Leave with Alt+F4; staff menu Ctrl+Alt+S
Exec=${browser:-google-chrome} --kiosk "--app=file://$dest/idempotent.html?booth"
Icon=idempotent-game
Terminal=false
Categories=Game;LogicGame;
Keywords=game;puzzle;booth;kiosk;event;Red Hat;
DESKTOP
command -v update-desktop-database >/dev/null && update-desktop-database "$apps" || true
command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -f -t "$icons" 2>/dev/null || true
echo "Installed to $dest. Look for Idempotent and Idempotent Booth in your app launcher."
