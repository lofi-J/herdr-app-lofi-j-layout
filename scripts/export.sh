#!/bin/sh
# Maintainer only: copy the lofi-j layout from this machine's Herdr home into
# this bundle, so the repository matches what runs here.
#
#   sh scripts/export.sh            # from ~/.config/herdr-app
#   HERDR_APP_HOME=/path sh scripts/export.sh
#
# Copies layouts/lofi-j.json + .svg, themes/lofi-j.json, the same for the
# lofi-j-amber colours, every mods/lofi-j-*
# (without the .d.ts / jsconfig.json files Herdr rewrites on start), and the
# layout:lofi-j, layout:lofi-j-amber and mod:lofi-j-editor sections of keys.json. Nothing else of the
# home is read: not settings.json, shared.json, layouts/.state or data/.

set -eu

HOME_DIR="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

[ -f "$HOME_DIR/layouts/lofi-j.json" ] || { echo "export: no lofi-j layout in $HOME_DIR" >&2; exit 1; }

mkdir -p "$ROOT/layouts" "$ROOT/themes" "$ROOT/mods"
for name in lofi-j lofi-j-amber; do
  [ -f "$HOME_DIR/layouts/$name.json" ] || continue
  cp "$HOME_DIR/layouts/$name.json" "$ROOT/layouts/$name.json"
  if [ -f "$HOME_DIR/layouts/$name.svg" ]; then cp "$HOME_DIR/layouts/$name.svg" "$ROOT/layouts/$name.svg"; fi
  cp "$HOME_DIR/themes/$name.json" "$ROOT/themes/$name.json"
done

rm -rf "$ROOT"/mods/lofi-j-*
for dir in "$HOME_DIR"/mods/lofi-j-*; do
  [ -d "$dir" ] || continue
  name="$(basename "$dir")"
  case "$name" in *.bak-*) continue ;; esac
  mkdir -p "$ROOT/mods/$name"
  (cd "$dir" && find . -type f ! -name '*.d.ts' ! -name 'jsconfig.json' ! -name '.*' -print) | while read -r f; do
    mkdir -p "$ROOT/mods/$name/$(dirname "$f")"
    cp "$dir/$f" "$ROOT/mods/$name/$f"
  done
done

# The settings panel's update check is Agentee's (it would install Agentee):
# shipped copies only check when the person turns it on.
python3 -I - "$ROOT/mods/lofi-j-settings/main.js" <<'PY'
import sys
p = sys.argv[1]
s = open(p, encoding="utf-8").read()
a = "if (this.value.updates?.checkOnOpen !== false) this.checkNow(cx);"
b = "if (this.value.updates?.checkOnOpen === true) this.checkNow(cx);"
if a in s:
    open(p, "w", encoding="utf-8").write(s.replace(a, b))
PY

python3 -I - "$HOME_DIR/keys.json" "$ROOT/keys.snippet.json" <<'PY'
import json, sys
keys = json.load(open(sys.argv[1], encoding="utf-8"))
out = {name: keys[name] for name in ("layout:lofi-j", "layout:lofi-j-amber", "mod:lofi-j-editor") if name in keys}
with open(sys.argv[2], "w", encoding="utf-8") as f:
    json.dump(out, f, indent=2, ensure_ascii=False)
    f.write("\n")
PY

echo "exported lofi-j from $HOME_DIR into $ROOT"
