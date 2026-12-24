#!/bin/sh
# Lofi-J — install the layout, theme and mods into the Herdr app (macOS / Linux).
#
#   git clone https://github.com/lofi-J/herdr-lofi-j.git herdr-lofi-j && sh herdr-lofi-j/install.sh
#
# Options via environment:
#   HERDR_APP_HOME=/path   another Herdr home (default ~/.config/herdr-app)
#   NO_SWITCH=1            install only; don't switch the window to lofi-j
#
# It backs up everything it replaces as *.bak-<time>, never overwrites a key
# you already use, adapts fonts this machine doesn't have, runs
# `herdr-app check` on every mod and switches to the layout when a window runs.
# Nothing outside the Herdr home is changed. Gitea (gt) is only checked.

set -eu

ROOT="$(cd "$(dirname "$0")" && pwd)"
HOME_DIR="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUPS=""
WARN=""

say() { printf '%s\n' "$*"; }
warn() { WARN="$WARN
  - $*"; }
backup() {
  [ -e "$1" ] || return 0
  cp -R "$1" "$1.bak-$STAMP"
  BACKUPS="$BACKUPS $(basename "$1").bak-$STAMP"
}

# 1. What must be there -------------------------------------------------------
command -v herdr-app >/dev/null 2>&1 || {
  say "Lofi-J: herdr-app not found. Install the Herdr app first (https://herdr.dev/download), open it once, then run this again." >&2
  exit 1
}
[ -d "$HOME_DIR/mods" ] && [ -f "$HOME_DIR/AGENTS.md" ] || {
  say "Lofi-J: $HOME_DIR is not set up yet. Open the Herdr app once (it writes its files there), then run this again." >&2
  exit 1
}
command -v python3 >/dev/null 2>&1 || {
  say "Lofi-J: python3 is needed to merge keys.json and adapt fonts." >&2
  exit 1
}

# 2. What the Gitea panel needs (checked, never changed) ---------------------
if command -v gt >/dev/null 2>&1; then
  if gt auth status >/dev/null 2>&1; then :; else
    warn "gt is installed but not logged in: run 'gt auth login' with your Gitea URL and an access token (scopes read:repository, read:issue). The Gitea panel shows this until then."
  fi
else
  warn "gt (Gitea CLI) not found: the Gitea panel (cmd-shift-i) needs it. Install from https://gitea.com/gitea/cli, put it on PATH, then 'gt auth login'."
fi
command -v node >/dev/null 2>&1 || warn "node not found: the Agents panel's token numbers need Node.js; the rest works without it."

# 3. Files --------------------------------------------------------------------
say "==> Lofi-J: installing into $HOME_DIR"
mkdir -p "$HOME_DIR/layouts" "$HOME_DIR/themes" "$HOME_DIR/mods"
for file in layouts/lofi-j.json layouts/lofi-j.svg themes/lofi-j.json \
  layouts/lofi-j-amber.json layouts/lofi-j-amber.svg themes/lofi-j-amber.json; do
  [ -f "$ROOT/$file" ] || continue
  backup "$HOME_DIR/$file"
  cp "$ROOT/$file" "$HOME_DIR/$file"
done
for dir in "$ROOT"/mods/lofi-j-*; do
  [ -d "$dir" ] || continue
  name="$(basename "$dir")"
  backup "$HOME_DIR/mods/$name"
  rm -rf "$HOME_DIR/mods/$name"
  cp -R "$dir" "$HOME_DIR/mods/$name"
done

# 4. Fonts this machine doesn't have fall back -------------------------------
python3 -I - "$HOME_DIR" <<'PY'
import json, os, re, shutil, subprocess, sys

home = sys.argv[1]

def have(family):
    if shutil.which("fc-list"):
        out = subprocess.run(["fc-list", ":", "family"], capture_output=True, text=True).stdout
        return any(family.lower() == f.strip().lower() for line in out.splitlines() for f in line.split(","))
    if shutil.which("mdfind"):
        out = subprocess.run(["mdfind", f"kMDItemFonts == '{family}'"], capture_output=True, text=True).stdout
        return bool(out.strip())
    return True  # can't tell: leave it

for name in ("lofi-j", "lofi-j-amber"):
    layout = os.path.join(home, "layouts", f"{name}.json")
    if not os.path.exists(layout):
        continue
    d = json.load(open(layout, encoding="utf-8"))
    for key in ("font", "ui_font"):
        if d.get(key) and not have(d[key]):
            print(f"    {name}: font '{d[key]}' not installed: {key} falls back to Herdr's default")
            del d[key]
    with open(layout, "w", encoding="utf-8") as f:
        json.dump(d, f, indent=2, ensure_ascii=False)
        f.write("\n")

clock = os.path.join(home, "mods", "lofi-j-clock", "main.js")
src = open(clock, encoding="utf-8").read()
m = re.search(r'const CLOCK_FONT = "([^"]*)";', src)
if m and not have(m.group(1)):
    for alt in ("Georgia", "Times New Roman", "Noto Serif", "DejaVu Serif", "Liberation Serif"):
        if have(alt):
            print(f"    clock font '{m.group(1)}' not installed: using {alt}")
            src = src.replace(m.group(0), f'const CLOCK_FONT = "{alt}";')
            open(clock, "w", encoding="utf-8").write(src)
            break
PY

# 5. Keys: add, never replace ---------------------------------------------------
KEYS="$HOME_DIR/keys.json"
backup "$KEYS"
python3 -I - "$KEYS" "$ROOT/keys.snippet.json" <<'PY'
import json, os, sys
keys_path, snippet_path = sys.argv[1], sys.argv[2]
snippet = json.load(open(snippet_path, encoding="utf-8"))
keys = {}
if os.path.exists(keys_path):
    try:
        keys = json.load(open(keys_path, encoding="utf-8"))
    except ValueError:
        print("    keys.json is not valid JSON: left untouched, add keys.snippet.json by hand")
        raise SystemExit(0)
kept = []
for section, bindings in snippet.items():
    target = keys.setdefault(section, {})
    for chord, action in bindings.items():
        if chord in target and target[chord] != action:
            kept.append(f"{section} {chord} (yours: {target[chord]}, lofi-j: {action})")
        target.setdefault(chord, action)
with open(keys_path, "w", encoding="utf-8") as f:
    json.dump(keys, f, indent=2, ensure_ascii=False)
    f.write("\n")
for k in kept:
    print("    kept your key:", k)
PY

# 6. Check and switch -----------------------------------------------------------
say "==> Lofi-J: checking mods"
failed=0
for mod in "$HOME_DIR"/mods/lofi-j-*; do
  [ -d "$mod" ] || continue
  case "$(basename "$mod")" in *.bak-*) continue ;; esac
  if ! herdr-app check "$mod" >/dev/null 2>&1; then
    say "    check failed: $(basename "$mod")  (herdr-app check $mod)" >&2
    failed=$((failed + 1))
  fi
done
[ "$failed" -eq 0 ] && say "    all lofi-j mods pass"

if [ "${NO_SWITCH:-0}" != "1" ]; then
  if herdr-app do layout.switch --name lofi-j >/dev/null 2>&1; then
    herdr-app do app.theme '{"name":"lofi-j"}' >/dev/null 2>&1 || true
    say "==> Lofi-J: layout switched (ctrl-shift-l cycles back)"
  else
    say "==> Lofi-J: no Herdr window answered. Open Herdr and run: herdr-app do layout.switch --name lofi-j"
  fi
fi

[ -n "$BACKUPS" ] && say "==> Lofi-J: backups:$BACKUPS"
[ -n "$WARN" ] && say "==> Lofi-J: still to do:$WARN"
say "==> Lofi-J: done."
[ "$failed" -eq 0 ]
