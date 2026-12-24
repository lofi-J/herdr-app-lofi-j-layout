// Claude Code's own sub-agents (its Agent tool): they run inside its process, so
// Herdr has no terminal for them. Claude Code writes one record for each, beside the
// session's log. No Herdr imports, so node can run it.
//
//   <root>/sessions/<pid>.json                          the session a process has open
//   <root>/projects/*/<session>/subagents/agent-*.meta.json  what it does, `finished`
//   …/agent-*.jsonl                                     its log, written as it works
//
// The process's HC_TERMINAL_ID says which terminal it is in, so nothing is guessed.

const KEEP = 5 * 60000; // a finished one stays this long
const FINISHED = 3; // and at most this many

// Lines: "S|pid|terminal|json", "T|changed|born|path", "M|path:json",
// "L|path:"model":"…"" (times in seconds).
const SCRIPT = `root=$1
stat -c %Y / >/dev/null 2>&1 && gnu=1 || gnu=
for file in "$root"/sessions/*.json; do
  pid=$(basename "$file" .json); kill -0 "$pid" 2>/dev/null || continue
  terminal=$(ps eww -o command= -p "$pid" 2>/dev/null | tr ' ' '\\n' | sed -n 's/^HC_TERMINAL_ID=//p' | tail -1)
  [ -n "$terminal" ] || continue
  echo "S|$pid|$terminal|$(tr -d '\\n' < "$file")"
  id=$(sed -n 's/.*"sessionId" *: *"\\([^"]*\\)".*/\\1/p' "$file" | head -1); [ -n "$id" ] || continue
  for dir in "$root"/projects/*/"$id"/subagents; do
    [ -d "$dir" ] || continue
    if [ -n "$gnu" ]; then find "$dir" -maxdepth 1 -name 'agent-*' -exec stat -c 'T|%Y|%W|%n' {} +
    else find "$dir" -maxdepth 1 -name 'agent-*' -exec stat -f 'T|%m|%B|%N' {} +; fi
    find "$dir" -maxdepth 1 -name 'agent-*.meta.json' -exec grep -H '' {} + | sed 's/^/M|/'
    find "$dir" -maxdepth 1 -name 'agent-*.jsonl' -exec grep -m1 -oH '"model":"claude[^"]*"' {} + | sed 's/^/L|/'
  done
done; true`;

const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

// "claude-opus-5-6" as "Opus 5.6"; "" for "inherit" and the like.
export function modelName(id) {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(id ?? "");
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}` : "";
}

// Map(terminal -> [{ id, name, kind, model, status, start, end }]); status is working,
// finished or stopped.
export function read(stdout, now) {
  const sessions = new Map(), times = new Map(), metas = new Map(), models = new Map();
  for (const line of String(stdout || "").split("\n")) {
    let m;
    if ((m = /^S\|\d+\|([^|]+)\|(.*)$/.exec(line))) {
      const session = parse(m[2]);
      if (session?.sessionId) sessions.set(session.sessionId, { terminal: m[1], startedAt: session.startedAt ?? 0 });
    } else if ((m = /^T\|(\d+)\|(-?\d+)\|(.*)$/.exec(line))) times.set(m[3], { changed: m[1] * 1000, born: m[2] * 1000 });
    else if ((m = /^M\|(.*?\.meta\.json):(.*)$/.exec(line))) metas.set(m[1], (metas.get(m[1]) ?? "") + m[2]);
    else if ((m = /^L\|(.*?\.jsonl):"model":"([^"]+)"$/.exec(line)) && !models.has(m[1])) models.set(m[1], m[2]);
  }
  const out = new Map();
  for (const [path, text] of metas) {
    const meta = parse(text);
    const [, id, agent] = /\/([^/]+)\/subagents\/agent-([^/]+)\.meta\.json$/.exec(path) ?? [];
    const session = sessions.get(id);
    if (!meta || !session) continue;
    const info = times.get(path), log = times.get(path.replace(/\.meta\.json$/, ".jsonl"));
    const changed = Math.max(info?.changed ?? 0, log?.changed ?? 0);
    const status = meta.stoppedByUser ? "stopped" : meta.finished ? "finished" : "working";
    // Unfinished, but from before this process: it ended with the one before.
    if (status === "working" ? changed < session.startedAt - 1000 : now - changed > KEEP) continue;
    const list = out.get(session.terminal) ?? out.set(session.terminal, []).get(session.terminal);
    list.push({
      id: agent,
      log: path.replace(/\.meta\.json$/, ".jsonl"),
      name: (meta.description || meta.name || meta.agentType || agent).replace(/\s+/g, " ").trim(),
      kind: meta.agentType ?? "",
      // The one its log says it runs on; before the first answer, the one asked for.
      model: modelName(models.get(path.replace(/\.meta\.json$/, ".jsonl"))) || modelName(meta.model) || modelName(meta.pickedEffortModel),
      status,
      start: info?.born > 0 ? info.born : log?.born > 0 ? log.born : changed,
      end: status === "working" ? null : changed,
    });
  }
  for (const [terminal, list] of out) {
    const over = list.filter((s) => s.end).sort((a, b) => b.end - a.end).slice(0, FINISHED);
    out.set(terminal, [...list.filter((s) => !s.end).sort((a, b) => a.start - b.start), ...over]);
  }
  return out;
}

export async function collect(run, root) {
  return read((await run("sh", ["-c", SCRIPT, "sh", root])).stdout, Date.now());
}
