#!/bin/sh
# Optional: show Cursor CLI in Herdr's AGENTS list.
#
#   sh extras/cursor/install.sh            # add the hooks
#   sh extras/cursor/install.sh --remove   # take them out again
#
# Cursor CLI doesn't report its status to the terminal, so Herdr sees a plain
# shell. These hooks report it. Changes only ~/.cursor/hooks.json (backed up,
# other hooks kept) and ~/.cursor/hooks/herdr-status.sh.

set -eu

ROOT="$(cd "$(dirname "$0")" && pwd)"
DIR="$HOME/.cursor"
command -v python3 >/dev/null 2>&1 || { echo "cursor hooks: python3 is needed" >&2; exit 1; }

python3 -I - "$DIR/hooks.json" "${1:-}" <<'PY'
import json, os, shutil, sys, time
path, remove = sys.argv[1], sys.argv[2] == "--remove"
SCRIPT = "/.cursor/hooks/herdr-status.sh"
STATES = {"sessionStart": "idle", "beforeSubmitPrompt": "working", "postToolUse": "working", "stop": "done", "sessionEnd": "clear"}
old = None
if os.path.exists(path):
    try:
        old = json.load(open(path, encoding="utf-8"))
        hooks = old.get("hooks", {})
        assert all(isinstance(v, list) for v in hooks.values())
    except (ValueError, AttributeError, AssertionError):
        sys.exit(f"cursor hooks: {path} is not a hooks file I can read: left untouched")
elif remove:
    sys.exit(0)
new = json.loads(json.dumps(old or {}))
new.setdefault("version", 1)
hooks = new.setdefault("hooks", {})
for event in list(hooks):
    kept = [h for h in hooks[event] if not (isinstance(h, dict) and SCRIPT in str(h.get("command", "")))]
    if kept or not hooks[event]:
        hooks[event] = kept
    else:
        del hooks[event]
if not remove:
    for event, state in STATES.items():
        hooks.setdefault(event, []).append({"command": f'"$HOME{SCRIPT}" {state}'})
if new == old:
    sys.exit(0)
os.makedirs(os.path.dirname(path), exist_ok=True)
if old is not None:
    backup = f"{path}.bak-{time.strftime('%Y%m%d-%H%M%S')}"
    shutil.copy2(path, backup)
    print("cursor hooks: backup", backup)
with open(path, "w", encoding="utf-8") as f:
    json.dump(new, f, indent=2, ensure_ascii=False)
    f.write("\n")
PY

if [ "${1:-}" = "--remove" ]; then
  rm -f "$DIR/hooks/herdr-status.sh"
  echo "cursor hooks: removed"
else
  mkdir -p "$DIR/hooks"
  cp "$ROOT/herdr-status.sh" "$DIR/hooks/herdr-status.sh"
  chmod +x "$DIR/hooks/herdr-status.sh"
  echo "cursor hooks: installed. Restart any Cursor CLI that is already open."
fi
