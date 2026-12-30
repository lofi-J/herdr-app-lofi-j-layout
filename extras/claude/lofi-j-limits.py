"""Keep Claude Code's plan limits where the Lofi-J Agents panel reads them.

Claude Code hands its status line command `rate_limits` on stdin. Pipe that
JSON in: this writes ~/.claude/lofi-j-layout/limits.json and prints nothing.
Only percentages and reset times are kept.
"""
import json, os, sys, tempfile, time

PATH = os.path.expanduser("~/.claude/lofi-j-layout/limits.json")
WINDOWS = ("five_hour", "seven_day")


def read(path):
    try:
        with open(path, encoding="utf-8") as f:
            value = json.load(f)
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def main():
    limits = json.load(sys.stdin).get("rate_limits") or {}
    old = read(PATH)
    out = {}
    for name in WINDOWS:
        kept = old.get(name)
        new = limits.get(name) or {}
        used, resets = new.get("used_percentage"), new.get("resets_at")
        if not isinstance(used, (int, float)) or not isinstance(resets, (int, float)):
            if kept:
                out[name] = kept
            continue
        # Every open session reports what it last heard. Within one window use
        # only grows, so a lower number or an earlier reset is an idle session's.
        # Reset times may differ by seconds between reports of one window.
        if kept:
            gap = resets - kept["resets_at"]
            if gap < -60 or (abs(gap) <= 60 and used < kept["used"]):
                out[name] = kept
                continue
        out[name] = {"used": used, "resets_at": resets, "at": int(time.time())}
    if not out:
        return
    os.makedirs(os.path.dirname(PATH), exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(PATH), prefix=".limits-")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(out, f)
    os.replace(tmp, PATH)


try:
    main()
except Exception:
    pass  # a status line must not fail over this
