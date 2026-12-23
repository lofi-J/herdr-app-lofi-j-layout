// What lofi-j-worktrees reads from git, with no herdr imports so node can test
// it. `git(cwd, args)` resolves to { code, stdout, stderr }. Read-only: nothing
// under .git is written, not even the index refresh.
//
// The diff row layout follows Herdr's shipped `changes` mod (Apache-2.0).

export const READ = ["--no-optional-locks", "--literal-pathspecs", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
const PLAIN = ["--no-ext-diff", "--no-textconv", "--no-color", "--no-renames"];
export const MAX_ROWS = 5000;
export const MAX_FILES = 1000;

async function must(git, cwd, args, codes = [0]) {
  const r = await git(cwd, [...READ, ...args]);
  if (!codes.includes(r.code)) throw new Error((r.stderr || r.stdout || `git ${args[0]} failed`).trim().split("\n")[0]);
  return r.stdout;
}

// `git worktree list --porcelain -z`: the main worktree first.
export function parseWorktrees(text) {
  const out = [];
  let cur = null;
  for (const field of text.split("\0")) {
    if (!field) { cur = null; continue; }
    const at = field.indexOf(" "), key = at < 0 ? field : field.slice(0, at), value = at < 0 ? "" : field.slice(at + 1);
    if (key === "worktree") { cur = { path: value, main: out.length === 0, head: null, branch: null, bare: false, locked: false, missing: false }; out.push(cur); }
    else if (!cur) continue;
    else if (key === "HEAD") cur.head = value;
    else if (key === "branch") cur.branch = value.replace(/^refs\/heads\//, "");
    else if (key === "bare") cur.bare = true;
    else if (key === "locked") cur.locked = true;
    else if (key === "prunable") cur.missing = true;
  }
  return out;
}

export async function listWorktrees(git, cwd) {
  return parseWorktrees(await must(git, cwd, ["worktree", "list", "--porcelain", "-z"]));
}

// A card's facts: uncommitted files, commits ahead of / behind the main
// worktree's commit, and the last commit.
export async function summary(git, tree, mainHead) {
  const [status, log, count] = await Promise.all([
    must(git, tree.path, ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"]),
    git(tree.path, [...READ, "log", "-1", "--format=%ct%x00%s"]),
    tree.main || !mainHead ? null : git(tree.path, [...READ, "rev-list", "--left-right", "--count", `${mainHead}...HEAD`]),
  ]);
  const [at, subject] = log.code === 0 ? log.stdout.replace(/\n$/, "").split("\0") : [];
  const [behind, ahead] = count?.code === 0 ? count.stdout.trim().split(/\s+/).map(Number) : [];
  return {
    // Another worktree or repo inside this one is listed as "dir/": not a change.
    changes: status.split("\0").filter((e) => e && !e.endsWith("/")).length,
    at: Number(at) || null, subject: subject ?? "", ahead: ahead ?? null, behind: behind ?? null,
  };
}

// What a scope compares with: "work" the last commit, "branch" where the
// branch left the main worktree's commit. Both end at the files on disk.
export async function baseOf(git, cwd, scope, mainHead) {
  const head = await git(cwd, [...READ, "rev-parse", "--verify", "-q", "HEAD"]);
  if (head.code !== 0) return (await must(git, cwd, ["hash-object", "-t", "tree", "/dev/null"])).trim(); // no commit yet
  if (scope !== "branch") return head.stdout.trim();
  return (await must(git, cwd, ["merge-base", mainHead, "HEAD"])).trim();
}

export async function changedFiles(git, cwd, base) {
  const [names, stats, fresh] = await Promise.all([
    must(git, cwd, ["diff", ...PLAIN, "--name-status", "-z", base]),
    must(git, cwd, ["diff", ...PLAIN, "--numstat", "-z", base]),
    must(git, cwd, ["ls-files", "--others", "--exclude-standard", "-z"]),
  ]);
  const files = new Map();
  const fields = names.split("\0");
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const path = fields[i + 1], status = fields[i][0];
    if (files.get(path)?.status !== "U") files.set(path, { path, status, add: 0, del: 0, fresh: false });
  }
  for (const line of stats.split("\0")) {
    const [add, del, ...rest] = line.split("\t"), file = files.get(rest.join("\t"));
    if (file) Object.assign(file, { add: Number(add) || 0, del: Number(del) || 0 });
  }
  for (const path of fresh.split("\0")) {
    if (path && !path.endsWith("/")) files.set(path, { path, status: "A", add: 0, del: 0, fresh: true });
  }
  return [...files.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

// Whether changed paths can show in a diff: not when git ignores them all (a
// dev server writing its cache). When git can't say, they can.
export async function matters(git, cwd, paths) {
  if (!paths.length || paths.length > 100 || paths.some((p) => /[\\/]\.git([\\/]|$)/.test(p))) return paths.length > 0;
  // check-ignore refuses --literal-pathspecs.
  const r = await git(cwd, ["--no-optional-locks", "check-ignore", "--", ...paths]);
  return r.code !== 0 || r.stdout.split("\n").filter(Boolean).length < paths.length;
}

// Text draws a tab as nothing: pad each to the next 4-column stop.
const untab = (text) => text.replace(/[^\t]*\t/g, (s) => s.slice(0, -1).padEnd((s.length - 1) - (s.length - 1) % 4 + 4));
const clip = (text) => (text.length > 2000 ? `${text.slice(0, 2000)}… (줄이 길어 잘랐습니다)` : text);

export function diffRows(text) {
  const lines = text.replace(/\n$/, "").split("\n"), first = lines.findIndex((l) => l.startsWith("@@"));
  if (first < 0) {
    return [{ kind: "", text: lines.some((l) => l.startsWith("Binary files")) ? "바이너리 파일이라 diff 를 표시할 수 없습니다"
      : lines.some((l) => /^(old|new) mode /.test(l)) ? "파일 권한만 바뀌었습니다" : "표시할 텍스트 변경이 없습니다" }];
  }
  let old = 0, next = 0;
  const rows = [];
  for (const line of lines.slice(first)) {
    if (rows.length >= MAX_ROWS) { rows.push({ kind: "", text: `변경이 많아 앞의 ${MAX_ROWS}줄만 표시합니다` }); break; }
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line), kind = line[0], body = clip(untab(line.slice(1))).replace(/\r$/, "") || " ";
    if (hunk) { old = +hunk[1]; next = +hunk[2]; rows.push({ kind: "@", text: clip(line) }); }
    else if (kind === "-") rows.push({ kind, old: old++, text: body });
    else if (kind === "+") rows.push({ kind, next: next++, text: body });
    else if (kind === " ") rows.push({ kind, old: old++, next: next++, text: body });
    else rows.push({ kind: "", text: line });
  }
  return rows;
}

export async function fileDiff(git, cwd, base, file) {
  const text = file.fresh
    ? await must(git, cwd, ["diff", ...PLAIN, "--no-index", "--", "/dev/null", file.path], [0, 1])
    : await must(git, cwd, ["diff", ...PLAIN, base, "--", file.path]);
  return text;
}

export function ago(seconds, now = Date.now()) {
  if (!seconds) return "";
  const m = Math.max(0, Math.round((now / 1000 - seconds) / 60));
  return m < 60 ? `${m}m` : m < 48 * 60 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}

// Where text is in the diff's lines, top to bottom, ignoring case:
// [{ row, start, end }]. Not in the "@@" lines, which only say where a part is.
export function findInRows(rows, text) {
  const want = text.normalize("NFC").toLowerCase(), hits = [];
  if (!want) return hits;
  rows.forEach((r, row) => {
    if (r.kind === "@" || r.kind === "") return;
    const line = r.text.toLowerCase();
    for (let at = line.indexOf(want); at >= 0; at = line.indexOf(want, at + want.length)) hits.push({ row, start: at, end: at + want.length });
  });
  return hits;
}
