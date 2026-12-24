// Which app or project uses the CPU and the memory: `ps` grouped into rows a
// person knows. No Herdr imports, so node can run it.
//
//   an app            every process inside its .app, helpers included
//   a project         dev tools (node, next-server, pnpm...) by the git folder
//                     they run in; a child without one takes its parent's
//   an agent          Claude Code, Codex, Cursor Agent...
//   macOS / System    the system's own processes
//
// CPU is a share of the whole machine (all cores = 100%), from the CPU time spent
// between two samples; memory is resident size, so pages shared between
// processes count more than once and compressed ones don't count.

const PS = ["-Axo", "pid=,ppid=,pcpu=,time=,rss=,comm="];

// "pid|folder" for each pid given: its working folder's git root, else the folder.
const FOLDERS = `list() {
  if [ -d /proc/self/cwd ]; then for p in "$@"; do d=$(readlink "/proc/$p/cwd" 2>/dev/null) && echo "$p|$d"; done
  else lsof -a -d cwd -Fpn -p "$(echo "$*" | tr ' ' ',')" 2>/dev/null | awk '/^p/{p=substr($0,2)} /^n/{print p "|" substr($0,2)}'; fi
}
list "$@" | sort -t'|' -k2 | { last=; top=; while IFS='|' read -r p d; do
  if [ "$d" != "$last" ]; then last=$d; top=$(git -C "$d" rev-parse --show-toplevel 2>/dev/null) || top=$d; fi
  echo "$p|$top"
done; }`;

// Saves an app's icon as a 64px PNG, unless one newer than the app is there.
const ICON = `app=$1; out=$2
[ -s "$out" ] && [ "$out" -nt "$app/Contents/Info.plist" ] && exit 0
name=$(plutil -extract CFBundleIconFile raw -o - "$app/Contents/Info.plist" 2>/dev/null) || exit 1
[ -n "$name" ] || exit 1
file="$app/Contents/Resources/$name"; [ -f "$file" ] || file="$file.icns"; [ -f "$file" ] || exit 1
mkdir -p "$(dirname "$out")" && sips -s format png -Z 64 "$file" --out "$out" >/dev/null 2>&1 && [ -s "$out" ]`;

const AGENTS = { claude: "Claude Code", codex: "Codex", "cursor-agent": "Cursor Agent", opencode: "OpenCode", gemini: "Gemini CLI", pi: "Pi" };
const SYSTEM = /^(\/System\/(?!Applications\/|Cryptexes\/App\/|Volumes\/)|\/usr\/(libexec|sbin)\/|\/sbin\/|\/Library\/Apple\/)/;

// "[dd-]hh:mm:ss" or "mm:ss.cc", in seconds.
export function seconds(text) {
  const [days, rest] = text.includes("-") ? text.split("-") : ["0", text];
  return Number(days) * 86400 + rest.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
}

export function parsePs(stdout) {
  const list = [];
  for (const line of String(stdout || "").split("\n")) {
    const m = /^\s*(\d+)\s+(\d+)\s+([\d.,]+)\s+(\S+)\s+(\d+)\s+(.+?)\s*$/.exec(line);
    if (!m || m[6] === "<defunct>") continue;
    list.push({ pid: Number(m[1]), ppid: Number(m[2]), pcpu: Number(m[3].replace(",", ".")), time: seconds(m[4]), rss: Number(m[5]) * 1024, comm: m[6] });
  }
  return list;
}

// A process's own short name: no folder, no version or arguments.
export function shortName(comm) {
  const name = comm.startsWith("/") ? comm.split("/").pop() : comm;
  return name.replace(/\s*\(v[\d.]+\)$/, "").replace(/^(npm|npx|pnpm|yarn|bun) .*/, "$1").replace(/^([\w.-]+|.* Helper(?: \([^)]*\))?): .*/, "$1") || comm;
}

// { app } for one the name tells, { system } for the OS's, {} for a dev tool.
export function identify(comm) {
  if (SYSTEM.test(comm)) return { system: true };
  // Xcode's git, clang and the like are tools, not Xcode.
  if (comm.includes(".app/Contents/Developer/")) return {};
  const inside = /\/([^/]+)\.app\//.exec(comm);
  if (inside) return { app: inside[1] === "Herdr Core" ? "Herdr" : inside[1] };
  const helper = /^([A-Z][\w .-]*?) Helper\b/.exec(comm);
  if (helper) return { app: helper[1] };
  const name = shortName(comm);
  if (name === "herdr-core") return { app: "Herdr" };
  if (AGENTS[name]) return { app: AGENTS[name], agent: name };
  const extension = /\/([^/]+)\.(systemextension|appex|xpc)\//.exec(comm);
  if (extension) return { app: extension[1].split(".").slice(-1)[0] === "network-extension" ? extension[1].split(".")[1] ?? extension[1] : extension[1] };
  return {};
}

// Rows from processes with { cpu, rss }; `folders` maps a pid to its folder.
export function group(list, folders, home, systemName = "macOS") {
  const byPid = new Map(list.map((p) => [p.pid, p]));
  const project = (p) => {
    for (let at = p, i = 0; at && i < 12; at = byPid.get(at.ppid), i++) {
      if (i && (at.id.app || at.id.system)) return null;
      const folder = folders.get(at.pid);
      if (folder && folder !== "/" && folder !== home && !folder.startsWith("/private/tmp") && !folder.startsWith("/tmp")) return folder;
    }
    return null;
  };
  for (const p of list) p.id = identify(p.comm);
  const rows = new Map();
  for (const p of list) {
    const parent = byPid.get(p.ppid)?.id?.app;
    // "Raycast Backend", a child of Raycast.
    const app = p.id.app ?? (parent && p.comm.startsWith(parent + " ") ? parent : null);
    const folder = app || p.id.system ? null : project(p);
    const name = app ?? (p.id.system ? systemName : folder ? folder.split("/").pop() : shortName(p.comm));
    const kind = app ? "app" : p.id.system ? "system" : folder ? "project" : "tool";
    const key = `${kind}:${folder ?? name}`;
    let row = rows.get(key);
    if (!row) rows.set(key, (row = { key, kind, name, folder, agent: p.id.agent ?? null, bundle: null, cpu: 0, rss: 0, processes: [] }));
    // The outermost .app: where its icon is.
    if (app && !row.agent) row.bundle ??= /^(\/.*?\.app)\//.exec(p.comm)?.[1] ?? null;
    row.cpu += p.cpu;
    row.rss += p.rss;
    row.processes.push({ pid: p.pid, name: shortName(p.comm), cpu: p.cpu, rss: p.rss });
  }
  return [...rows.values()];
}

export class Apps {
  constructor(run) {
    this.run = run;
    this.last = null; // { at, times: Map(pid -> { time, comm }) }
    this.folders = new Map(); // pid -> { comm, folder }
    this.icons = new Map(); // .app -> its icon's file under the Herdr home, or null
    this.smooth = new Map(); // pid -> the CPU share shown last
  }

  // Rows for this moment. `cores` and `platform` come from the machine's probe.
  async sample({ cores, platform, home }) {
    const result = await this.run("ps", PS);
    const at = Date.now();
    const list = parsePs(result.stdout);
    if (!list.length) throw new Error(result.stderr || "ps returned nothing");
    const wall = this.last ? (at - this.last.at) / 1000 : 0;
    const smooth = new Map();
    for (const p of list) {
      const was = this.last?.times.get(p.pid);
      // Linux's ps counts whole seconds only: its own average is better there.
      const now = platform === "macos" && wall > 0.5 && was?.comm === p.comm ? (Math.max(0, p.time - was.time) / wall) * 100 : p.pcpu;
      const share = now / Math.max(1, cores || 1);
      const before = this.smooth.get(p.pid);
      p.cpu = before === undefined ? share : before * 0.4 + share * 0.6;
      smooth.set(p.pid, p.cpu);
    }
    this.smooth = smooth;
    this.last = { at, times: new Map(list.map((p) => [p.pid, { time: p.time, comm: p.comm }])) };
    await this.findFolders(list);
    return group(list, new Map([...this.folders].map(([pid, f]) => [pid, f.folder])), home, platform === "macos" ? "macOS" : "System");
  }

  // The icon of a .app, taken once; null while it isn't there. `root` is the Herdr
  // home. The files stay in its data folder, on this computer.
  icon(bundle) { return this.icons.get(bundle) ?? null; }
  async findIcons(bundles, root) {
    for (const bundle of bundles) {
      if (!bundle || this.icons.has(bundle)) continue;
      this.icons.set(bundle, null);
      const file = `data/lofi-j-system/icons/${bundle.split("/").pop().replace(/\.app$/, "").replace(/[^\p{L}\p{N}._-]/gu, "_")}.png`;
      try {
        if ((await this.run("sh", ["-c", ICON, "sh", bundle, `${root}/${file}`])).code === 0) this.icons.set(bundle, file);
      } catch { /* the general app icon stays */ }
    }
  }

  // Working folders of dev tools, asked once per process.
  async findFolders(list) {
    const alive = new Map(list.map((p) => [p.pid, p]));
    for (const [pid, f] of this.folders) if (alive.get(pid)?.comm !== f.comm) this.folders.delete(pid);
    const ask = list.filter((p) => { const id = identify(p.comm); return !id.app && !id.system && !this.folders.has(p.pid); }).slice(0, 300);
    if (!ask.length) return;
    const found = new Map();
    try {
      const result = await this.run("sh", ["-c", FOLDERS, "sh", ...ask.map((p) => String(p.pid))]);
      for (const line of result.stdout.split("\n")) {
        const cut = line.indexOf("|");
        if (cut > 0) found.set(Number(line.slice(0, cut)), line.slice(cut + 1));
      }
    } catch { /* no lsof or git: tools keep their own names */ }
    for (const p of ask) this.folders.set(p.pid, { comm: p.comm, folder: found.get(p.pid) ?? null });
  }
}
