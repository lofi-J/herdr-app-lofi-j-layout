#!/bin/sh
# Tells Herdr what Cursor CLI is doing, so it shows up in AGENTS.
# Usage (from hooks.json): herdr-status.sh idle|working|done|clear
# Never blocks Cursor: always answers {} and exits 0.
cat >/dev/null 2>&1
echo '{}'
[ -n "$HC_TERMINAL_ID" ] || exit 0

# Write to the terminal of the Cursor CLI that ran this hook. Stopping at the
# nearest one keeps the editor, and a Cursor run by another agent, out of it.
pid=$PPID
while [ "${pid:-0}" -gt 1 ]; do
  case "$(ps -o command= -p "$pid")" in
    */cursor-agent/versions/*)
      tty=$(ps -o tty= -p "$pid" | tr -d ' ')
      case "$tty" in ''|'?'*) exit 0 ;; esac
      if [ "$1" = clear ]; then msg='state=clear'; else msg="state=$1:app=cursor"; fi
      printf '\033]7501;%s\033\\' "$msg" 2>/dev/null >"/dev/$tty"
      exit 0 ;;
  esac
  pid=$(ps -o ppid= -p "$pid" | tr -d ' ')
done
exit 0
