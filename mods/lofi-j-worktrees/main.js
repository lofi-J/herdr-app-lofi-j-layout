// Lofi-J worktrees: the git worktrees of the focused folder's repo, in the right
// panel (panel-worktrees). A click opens the same mod as a dialog (props.path):
// the changed files at the left, the picked file's diff beside them. Read-only.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, Scrollbar, v_virtual_list, VirtualListScrollHandle, Input, InputState } from "gpui-base";
import { exec, focused, spaces, home, theme, layout, settings, window, props, openOverlay, closeOverlay, checking, watchFolder, notify } from "herdr";
import { listWorktrees, summary, baseOf, changedFiles, fileDiff, diffRows, findInRows, matters, ago, MAX_FILES } from "./tree.js";

const REFRESH_MS = 10_000;
// The dialog reads when files change; this is for what a watch misses, and for
// folders that can't be watched (another machine).
const WATCHED_MS = 30_000, UNWATCHED_MS = 5_000;
const ICONS = "mods/lofi-j-gitea/icons";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}
function panelShown() {
  const root = layout(), panel = find(root, "panel");
  return Boolean(panel) && !panel.hidden && find(root, "panel-body")?.active === "panel-worktrees";
}

// The focused terminal's folder, and its machine (null: this one).
function place() {
  const f = focused(), space = spaces().find((s) => s.active);
  if (f?.cwd) return { cwd: f.cwd, on: f.terminal?.includes("/") ? f.terminal.split("/")[0] : null };
  return { cwd: space?.folder || home(), on: space?.machine ?? null };
}
const gitOn = (on) => (cwd, args) => exec("git", args, { cwd, on, timeout: 20_000 });
const nameOf = (path) => path.replace(/\/+$/, "").split("/").pop() || path;
const labelOf = (tree) => tree.branch ?? (tree.head ? `detached ${tree.head.slice(0, 8)}` : nameOf(tree.path));
const message = (e) => String(e?.message ?? e);

// The folder in the editor behind the `code` command (VS Code, or Cursor when it
// took the name), and a file of it in that window.
async function openInCode(folder, file) {
  const root = folder.replace(/\/+$/, "") || "/";
  let why;
  try {
    const r = await exec("code", file ? [root, "--goto", `${root}/${file}`] : [root], { timeout: 20_000 });
    if (r.code === 0) return;
    why = (r.stderr || r.stdout).trim().split("\n")[0];
  } catch (e) { why = message(e); }
  if (/ENOENT|No such file|not found|os error 2/i.test(why)) why = "code 명령이 없습니다. VS Code 명령 팔레트에서 Shell Command: Install 'code' command in PATH 를 실행하세요.";
  notify({ title: "code 로 열지 못했습니다", body: why, level: "error" });
}

// Every typed word is somewhere in the text.
function hasWords(text, query) {
  const all = text.normalize("NFC").toLowerCase();
  return query.normalize("NFC").toLowerCase().trim().split(/\s+/).every((word) => all.includes(word));
}
const matches = (tree, query) => hasWords([labelOf(tree), tree.path, tree.subject ?? ""].join("\n"), query);

// Wide glyphs take two columns; for the diff's scrolling width.
const wide = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff01-\uff60\uffe0-\uffe6]/g;
const columns = (text) => text.length + (text.match(wide)?.length ?? 0);
const rowHeight = (size) => Math.ceil(size * 1.8), charWidth = (size) => size * 0.64;

export default class Worktrees extends View {
  init(_props, cx) {
    this.dialog = Boolean(props()?.path);
    this.loading = false;
    this.error = null;
    this.at = 0;
    // Escape is the app's: it closes the dialog before a key handler sees it. A
    // binding of our own on the search boxes, deeper in, comes first.
    try { cx.bind_keys([{ keystroke: "escape", action: "lofi_j_search_escape", context: "LofiJSearch" }]); } catch {}
    if (this.dialog) this.initDialog(cx);
    else this.initPanel(cx);
  }

  // ---- panel ----

  initPanel(cx) {
    this.trees = null; // null: nothing read yet
    this.key = null;
    this.none = null;
    this.query = "";
    this.input = InputState.new({ placeholder: "브랜치 · 폴더 · 커밋 검색" });
    this.input.on("change", (_e, cx) => { this.query = this.input.value(); cx.notify(); });
    if (checking()) return;
    cx.timer.every(1500, (cx) => {
      if (!panelShown() || window()?.visible === false) return;
      if (JSON.stringify(place()) !== this.key || Date.now() - this.at > REFRESH_MS) this.load(cx);
    });
  }

  load(cx) {
    if (this.loading) return;
    this.loading = true;
    const at = place(), git = gitOn(at.on);
    this.key = JSON.stringify(at);
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const top = await git(at.cwd, ["rev-parse", "--show-toplevel"]);
        if (top.code !== 0) { this.trees = []; this.error = null; this.none = "git 저장소가 아닌 폴더입니다"; return; }
        const trees = await listWorktrees(git, at.cwd), main = trees[0];
        // A few at a time: a repo can have many.
        const queue = trees.filter((t) => !t.bare && !t.missing);
        await Promise.all(Array.from({ length: 4 }, async () => {
          for (let tree; (tree = queue.shift());) {
            try { Object.assign(tree, await summary(git, tree, main.head)); }
            catch (e) { tree.error = message(e); }
          }
        }));
        this.trees = [main, ...trees.slice(1).sort((a, b) => (b.at ?? 0) - (a.at ?? 0))];
        this.on = at.on;
        this.here = top.stdout.trim();
        this.none = null;
        this.error = null;
      } catch (e) {
        this.trees = [];
        this.none = null;
        this.error = message(e);
      } finally {
        this.loading = false;
        this.at = Date.now();
        cx.notify();
      }
    });
  }

  openTree(tree) {
    const main = this.trees[0];
    openOverlay({
      mod: "lofi-j-worktrees", kind: "dialog", width: 0.88, height: 0.88,
      props: { path: tree.path, label: labelOf(tree), on: this.on ?? null, main: tree.main || main.bare ? null : { path: main.path, label: labelOf(main) } },
    });
  }

  clearSearch(cx) {
    this.input.set_value("");
    this.query = "";
    cx.notify();
  }

  // Esc in a search box only takes the keyboard out of it: the text stays, and
  // the next Esc is the dialog's.
  leaveSearch(input, cx) {
    if (this.dialog) this.handle.focus();
    else input.blur();
    cx.stop_propagation();
    cx.notify();
  }

  searchBar(t) {
    return h_flex().flex_none().mx(8).mt(8).h(28).px(8).gap(6).items_center().rounded(6).border(1).border_color(t.border)
      .key_context("LofiJSearch").on_action("lofi_j_search_escape", (_e, cx) => this.leaveSearch(this.input, cx))
      .child(svg("mods/lofi-j-chrome/icons/search.svg").size(12).flex_none().text_color(t.dim))
      .child(Input.new(this.input).flex_1().text_size(12).text_color(t.foreground))
      .when(this.query.length > 0, (el) => el.child(div().id("wt-search-clear").size(18).flex_none()
        .flex().items_center().justify_center().rounded(4).text_color(t.dim).cursor_pointer().tooltip("검색 지우기")
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => this.clearSearch(cx))
        .child(svg("mods/lofi-j-tabs/icons/close.svg").size(11))));
  }

  // Opens `code`; inside a card, without the card's own click.
  codeButton(t, id, tip, open) {
    return div().id(id).size(20).flex_none().flex().items_center().justify_center().rounded(4).text_color(t.dim).cursor_pointer()
      .hover((s) => s.bg(t.selected).text_color(t.accent)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); open(); })
      .child(svg("mods/lofi-j-worktrees/icons/code.svg").size(13));
  }

  chip(t, text, color) {
    return div().flex_none().px(5).rounded(3).border_1().border_color(color).text_size(10).line_height("14px").text_color(color).child(text);
  }

  card(t, tree) {
    const off = tree.missing || tree.bare;
    return v_flex().id(`wt-${tree.path}`).w_full().gap(4).p(8).rounded(6).bg(t.raised).tooltip(tree.path)
      .when(!off, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => this.openTree(tree)))
      .child(h_flex().w_full().min_w(0).items_center().gap(6)
        .child(svg("mods/lofi-j-tabs/icons/branch.svg").size(12).flex_none().text_color(t.dim))
        .child(div().min_w(0).truncate().font_medium().text_color(t.foreground).child(labelOf(tree)))
        .when(tree.main, (el) => el.child(this.chip(t, "기본", t.dim)))
        .when(tree.path === this.here, (el) => el.child(this.chip(t, "현재", t.accent)))
        .when(tree.locked, (el) => el.child(this.chip(t, "잠김", t.dim)))
        .child(div().flex_1())
        .child(div().flex_none().text_size(11).text_color(t.dim).child(ago(tree.at)))
        // `code` runs here, so another machine's folder can't be opened.
        .when(!off && !this.on, (el) => el.child(this.codeButton(t, `wt-code-${tree.path}`, "code 로 열기", () => openInCode(tree.path)))))
      .when(Boolean(tree.subject), (el) => el.child(div().w_full().truncate().text_color(t.muted).child(tree.subject)))
      .child(h_flex().w_full().min_w(0).gap(8).items_center().text_size(11).text_color(t.dim)
        .child(off ? div().text_color(t.blocked).child(tree.missing ? "폴더가 없습니다" : "bare 저장소")
          : tree.error ? div().min_w(0).truncate().text_color(t.blocked).child(tree.error)
          : div().flex_none().text_color(tree.changes ? t.ansi3 : t.dim).child(tree.changes ? `변경 ${tree.changes}` : "변경 없음"))
        .when(tree.ahead > 0, (el) => el.child(div().flex_none().text_color(t.done).child(`↑${tree.ahead}`)))
        .when(tree.behind > 0, (el) => el.child(div().flex_none().child(`↓${tree.behind}`)))
        .child(div().flex_1())
        .child(div().min_w(0).truncate().child(nameOf(tree.path))));
  }

  panel(t) {
    const query = this.query.trim();
    const trees = this.trees ?? [], shown = query ? trees.filter((tree) => matches(tree, query)) : trees, repo = trees[0] ? nameOf(trees[0].path) : "";
    const line = (text, color = t.dim) => div().w_full().px(4).py(4).text_color(color).child(text);
    return v_flex().size_full().bg(t.surface).text_size(12)
      .child(h_flex().flex_none().w_full().h(30).px(9).gap(6).items_center().border_b(1).border_color(t.border)
        .child(div().flex_none().w(6).h(6).rounded_full().bg(this.loading ? t.working : this.error ? t.blocked : trees.length ? t.done : t.dim))
        .child(div().flex_none().text_size(13).font_semibold().text_color(t.foreground).child("Worktrees"))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(repo))
        .when(trees.length > 0, (el) => el.child(div().flex_none().px(5).rounded(4).bg(t.raised).text_size(11).text_color(t.dim).child(query ? `${shown.length}/${trees.length}` : String(trees.length))))
        .child(h_flex().id("wt-refresh").flex_none().items_center().gap(4).px(7).py(2).rounded(5).text_size(11)
          .text_color(t.done).bg(`${t.done}1a`).cursor_pointer().hover((s) => s.bg(`${t.done}33`))
          .on_click((_e, cx) => this.load(cx))
          .child(svg(`${ICONS}/refresh.svg`).size(12)).child("refresh")))
      .when(trees.length > 0, (el) => el.child(this.searchBar(t)))
      .child(div().id("wt-scroll").flex_1().min_h(0).overflow_y_scrollbar()
        .child(v_flex().w_full().p(8).gap(4)
          .when(!this.trees, (el) => el.child(line("불러오는 중…")))
          .when(Boolean(this.none), (el) => el.child(line(this.none)))
          .when(Boolean(this.error), (el) => el.child(line(this.error, t.blocked)))
          .children(shown.map((tree) => this.card(t, tree)))
          .when(trees.length > 0 && !shown.length, (el) => el.child(line(`"${query}" 와 맞는 worktree 가 없습니다`)))
          .when(trees.length === 1 && !query, (el) => el.child(line("추가로 만든 worktree 가 없습니다")))));
  }

  // ---- dialog ----

  initDialog(cx) {
    this.scope = null;  // "work" | "branch"; null until the first read picks one
    this.files = null;
    this.open = null;   // the picked file's path
    this.text = null;
    this.query = "";    // filters the files
    this.input = this.searchInput("파일 이름 · 경로 검색", "files", (text) => { this.query = text; });
    this.finding = false; // the find bar over the diff
    this.findInput = this.searchInput("이 diff 에서 찾기", "find", () => this.find(true));
    this.findInput.on("submit", (_e, cx) => this.step(1, cx));
    this.typing = null; // which of the two has the keyboard
    this.list = VirtualListScrollHandle.new();
    this.setRows([]);
    this.turn = 0;      // the newest read wins
    this.touched = [];  // changed paths not looked at yet
    this.due = false;
    this.next = 0;      // no read for a change before this
    this.stale = false;
    this.watching = false;
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (checking()) return;
    this.read(cx);
    cx.timer.every(1000, (cx) => {
      if (this.loading || window()?.visible === false) return;
      if (this.stale || Date.now() - this.at > (this.watching ? WATCHED_MS : UNWATCHED_MS)) this.read(cx);
    });
    if (!props().on) this.follow(cx);
  }

  // Agents keep working in a worktree. Commits land in its git folder, which for
  // an added worktree is inside the main one's .git.
  follow(cx) {
    const { path } = props();
    cx.spawn(async (cx) => {
      const r = await gitOn(null)(path, ["rev-parse", "--absolute-git-dir"]).catch(() => null);
      const gitDir = r?.code === 0 ? r.stdout.trim() : null;
      this.watch(path, cx);
      if (gitDir && !gitDir.startsWith(`${path}/`)) this.watch(gitDir, cx);
    });
  }

  watch(dir, cx) {
    cx.spawn(async (cx) => {
      try {
        this.watching = true;
        for (;;) this.touch(await watchFolder(dir), cx);
      } catch (e) {
        this.watching = false; // the timer reads more often instead
        console.log(`lofi-j-worktrees: not watching ${dir}: ${message(e)}`);
      }
    });
  }

  // Gathers a burst of saves, and leaves a pause after each read in proportion to
  // what it took, so a build or an install doesn't keep git running.
  touch(paths, cx) {
    this.touched.push(...paths);
    if (this.due || !this.touched.length) return;
    this.due = true;
    cx.timer.after(Math.max(120, this.next - Date.now()), (cx) => {
      this.due = false;
      if (this.loading) { this.touch([], cx); return; }
      const changed = [...new Set(this.touched)];
      this.touched = [];
      cx.spawn(async (cx) => {
        if (!(await matters(gitOn(null), props().path, changed).catch(() => true))) return;
        if (this.loading || window()?.visible === false) this.stale = true; // the timer picks it up
        else this.read(cx);
      });
    });
  }

  searchInput(placeholder, name, change) {
    const input = InputState.new({ placeholder });
    input.on("change", (_e, cx) => { change(input.value()); cx.notify(); });
    input.on("focus", () => { this.typing = name; });
    input.on("blur", () => { if (this.typing === name) this.typing = null; });
    return input;
  }

  // The find bar's matches in the shown diff. `jump`: go to the first one;
  // otherwise (the diff was read again) stay near the same one.
  find(jump) {
    this.hits = this.finding ? findInRows(this.rows, this.findInput.value()) : [];
    this.hit = jump ? 0 : Math.min(this.hit ?? 0, Math.max(0, this.hits.length - 1));
    this.hitsOn = new Map();
    this.hits.forEach((h, i) => { this.hitsOn.set(h.row, [...(this.hitsOn.get(h.row) ?? []), { ...h, i }]); });
    if (jump) this.reveal();
  }

  reveal() {
    const h = this.hits[this.hit];
    if (h) this.list.scroll_to_item(h.row, "center");
  }

  step(by, cx) {
    if (!this.hits.length) return;
    this.hit = (this.hit + by + this.hits.length) % this.hits.length;
    this.reveal();
    cx.notify();
  }

  openFind(cx) {
    this.finding = true;
    this.findInput.focus();
    this.findInput.set_selected_range({ start: 0, end: this.findInput.value().length });
    this.find(true);
    cx.notify();
  }

  closeFind(cx) {
    this.finding = false;
    this.find(false);
    this.handle.focus();
    cx.notify();
  }

  shownFiles() {
    const files = this.files ?? [];
    return this.query.trim() ? files.filter((f) => hasWords(f.path, this.query)) : files;
  }

  setRows(rows) {
    this.rows = rows;
    this.find(false);
    this.longest = rows.reduce((n, r) => Math.max(n, columns(r.text)), 0);
    this.digits = String(rows.reduce((n, r) => Math.max(n, r.old ?? 0, r.next ?? 0), 0)).length;
  }

  read(cx) {
    const p = props(), git = gitOn(p.on), turn = ++this.turn, started = Date.now();
    this.loading = true;
    this.stale = false;
    cx.spawn(async (cx) => {
      try {
        let scope = this.scope ?? "work";
        const files = async () => {
          const main = scope === "branch" ? await git(p.main.path, ["rev-parse", "HEAD"]) : null;
          const base = await baseOf(git, p.path, scope, main?.stdout.trim());
          return { base, list: await changedFiles(git, p.path, base) };
        };
        let next = await files();
        // All committed: show what the branch did instead of an empty list.
        if (!this.scope && !next.list.length && p.main) { scope = "branch"; next = await files(); }
        if (turn !== this.turn) return;
        this.scope = scope;
        this.base = next.base;
        this.files = next.list;
        this.error = null;
        if (!next.list.some((f) => f.path === this.open)) this.open = next.list[0]?.path ?? null;
        await this.readDiff(git, turn);
      } catch (e) {
        if (turn === this.turn) { this.error = message(e); this.files ??= []; }
      } finally {
        if (turn === this.turn) {
          this.loading = false;
          this.at = Date.now();
          this.next = this.at + Math.min(5000, Math.max(250, 2 * (this.at - started)));
        }
        cx.notify();
      }
    });
  }

  async readDiff(git, turn) {
    const file = this.files.find((f) => f.path === this.open), key = `${this.base}\0${this.open}`;
    let text = "", rows = [];
    if (file) {
      try { text = await fileDiff(git, props().path, this.base, file); rows = null; }
      catch (e) { rows = [{ kind: "", text: `diff 를 읽지 못했습니다: ${message(e)}` }]; text = null; }
    }
    if (turn !== this.turn) return;
    // Unchanged since the last read: keep the rows.
    if (rows === null && this.shown === key && this.text === text) return;
    this.shown = key;
    this.text = text;
    this.setRows(rows ?? diffRows(text));
    // Another file starts at its top, or at its first match.
    if (this.shownPath !== this.open) {
      this.shownPath = this.open;
      if (this.rows.length) this.list.scroll_to_item(0);
      this.find(true);
    }
  }

  pick(path, cx) {
    if (path === this.open) return;
    this.open = path;
    this.setRows([]);
    this.shown = null;
    if (this.loading) this.stale = true; // this drops a read under way: do it after
    const turn = ++this.turn;
    this.loading = true;
    cx.spawn(async (cx) => {
      try { await this.readDiff(gitOn(props().on), turn); }
      finally { if (turn === this.turn) this.loading = false; cx.notify(); }
    });
    cx.notify();
  }

  // The full path, so an agent working in any folder finds this worktree's file.
  copyPath(path, cx) {
    cx.write_to_clipboard(`${props().path.replace(/\/+$/, "")}/${path}`);
    const copied = this.copied = { path };
    cx.timer.after(1500, (cx) => { if (this.copied === copied) { this.copied = null; cx.notify(); } });
    cx.notify();
  }

  setScope(scope, cx) {
    if (scope === this.scope) return;
    this.scope = scope;
    this.files = null;
    this.setRows([]);
    this.shown = null;
    this.read(cx);
    cx.notify();
  }

  onKey(e, cx) {
    if (e.key.toLowerCase() === "f" && (e.modifiers.platform || e.modifiers.control)) { this.openFind(cx); cx.stop_propagation(); return; }
    // j and k are letters while a search box has the keyboard.
    const letters = !this.typing;
    const step = e.key === "down" || (letters && e.key === "j") ? 1 : e.key === "up" || (letters && e.key === "k") ? -1 : 0;
    if (step && this.typing === "find") { this.step(step, cx); cx.stop_propagation(); return; }
    const files = this.shownFiles().slice(0, MAX_FILES);
    if (!step || !files.length) return;
    const at = files.findIndex((f) => f.path === this.open);
    this.pick(files[Math.min(files.length - 1, Math.max(0, at + step))].path, cx);
    cx.stop_propagation();
  }

  fileRow(t, f) {
    const cut = f.path.lastIndexOf("/"), on = f.path === this.open;
    const color = f.status === "A" ? t.ansi2 : f.status === "D" || f.status === "U" ? t.ansi1 : t.ansi3;
    return h_flex().id(`wt-file-${f.path}`).w_full().h(26).flex_none().px(8).gap(7).items_center().rounded(6).cursor_pointer()
      .when(on, (el) => el.bg(t.selected)).hover((s) => s.bg(on ? t.selected : t.hover))
      .tooltip(`${f.path}\n누르면 전체 경로를 복사합니다`)
      .on_click((_e, cx) => { this.copyPath(f.path, cx); this.pick(f.path, cx); })
      .child(div().w(10).flex_none().text_size(11).text_color(color).child(f.status))
      .child(div().max_w(190).flex_none().truncate().text_color(t.foreground).child(f.path.slice(cut + 1)))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(cut < 0 ? "" : f.path.slice(0, cut)))
      .when(this.copied?.path === f.path, (el) => el.child(div().flex_none().text_size(11).text_color(t.accent).child("경로 복사됨")))
      .when(f.fresh, (el) => el.child(div().flex_none().text_size(11).text_color(t.ansi2).child("새 파일")))
      .when(f.add > 0, (el) => el.child(div().flex_none().text_size(11).text_color(t.ansi2).child(`+${f.add}`)))
      .when(f.del > 0, (el) => el.child(div().flex_none().text_size(11).text_color(t.ansi1).child(`−${f.del}`)));
  }

  // A line's text, its matches tinted and the current one stronger.
  lineText(t, r, hits) {
    const box = div().flex_1().min_w(0).whitespace_nowrap();
    if (!hits) return box.child(r.text);
    const parts = [];
    let at = 0;
    for (const h of hits) {
      if (h.start > at) parts.push(div().flex_none().child(r.text.slice(at, h.start)));
      parts.push(div().flex_none().rounded(2).bg(h.i === this.hit ? t.ansi3 : `${t.ansi3}44`)
        .when(h.i === this.hit, (el) => el.text_color(t.background)).child(r.text.slice(h.start, h.end)));
      at = h.end;
    }
    if (at < r.text.length) parts.push(div().flex_none().child(r.text.slice(at)));
    return h_flex().flex_1().min_w(0).whitespace_nowrap().children(parts);
  }

  findBar(t) {
    const typed = this.findInput.value().length > 0, some = this.hits.length > 0;
    const button = (id, text, tip, act) => div().id(id).size(20).flex_none().flex().items_center().justify_center().rounded(4)
      .text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip)
      .on_click((_e, cx) => act(cx)).child(text);
    return h_flex().h(34).flex_none().px(14).gap(6).items_center().border_b(1).border_color(t.border).bg(t.raised)
      .key_context("LofiJSearch").on_action("lofi_j_search_escape", (_e, cx) => this.leaveSearch(this.findInput, cx))
      .child(svg("mods/lofi-j-chrome/icons/search.svg").size(12).flex_none().text_color(t.dim))
      .child(Input.new(this.findInput).flex_1().text_size(12).text_color(t.foreground))
      .when(typed, (el) => el.child(div().flex_none().text_size(11).text_color(some ? t.dim : t.blocked)
        .child(some ? `${this.hit + 1}/${this.hits.length}` : "없음")))
      .child(button("wt-find-prev", "↑", "이전 (↑)", (cx) => this.step(-1, cx)))
      .child(button("wt-find-next", "↓", "다음 (Enter, ↓)", (cx) => this.step(1, cx)))
      .child(button("wt-find-close", svg("mods/lofi-j-tabs/icons/close.svg").size(11), "검색 닫기", (cx) => this.closeFind(cx)));
  }

  diffRow(t, r, size, index) {
    const number = (n) => div().w(Math.ceil(Math.max(3, this.digits) * charWidth(size)) + 4).flex_none().text_right().text_color(t.dim).child(n === undefined ? "" : String(n));
    const row = h_flex().w_full().h(rowHeight(size)).flex_none().items_center();
    if (r.kind === "@") return row.px(12).bg(t.raised).text_color(t.dim).child(div().min_w(0).truncate().child(r.text));
    if (r.kind === "") return row.px(12).text_color(t.dim).child(r.text);
    return row.gap(8)
      .when(r.kind === "+", (el) => el.bg(`${t.ansi2}18`)).when(r.kind === "-", (el) => el.bg(`${t.ansi1}18`))
      .child(number(r.old)).child(number(r.next))
      .child(div().w(8).flex_none().text_color(r.kind === "+" ? t.ansi2 : t.ansi1).child(r.kind.trim()))
      .child(this.lineText(t, r, this.hitsOn.get(index)));
  }

  dialogView(t) {
    const p = props(), files = this.files ?? [], shown = this.shownFiles(), size = settings().font_size ?? 13;
    const add = files.reduce((n, f) => n + f.add, 0), del = files.reduce((n, f) => n + f.del, 0);
    const scope = (id, text, tip) => div().id(`wt-scope-${id}`).px(9).h(22).flex().items_center().rounded(5).text_size(11).cursor_pointer()
      .bg(this.scope === id ? t.selected : "#00000000").text_color(this.scope === id ? t.foreground : t.dim)
      .hover((s) => s.text_color(t.foreground)).tooltip(tip).on_click((_e, cx) => this.setScope(id, cx)).child(text);
    const width = this.longest * charWidth(size) + 2 * (Math.max(3, this.digits) * charWidth(size) + 4) + 60;
    const empty = this.error ?? (!this.files ? "불러오는 중…" : files.length ? null
      : this.scope === "branch" ? "이 브랜치에서 바뀐 파일이 없습니다" : "커밋하지 않은 변경이 없습니다");
    return v_flex().id("wt-dialog").size_full().min_h(0).overflow_hidden().bg(t.surface).text_size(12).text_color(t.foreground)
      .track_focus(this.handle).on_key_down((e, cx) => this.onKey(e, cx))
      .child(h_flex().h(42).flex_none().px(14).gap(10).items_center().border_b(1).border_color(t.border)
        .child(svg("mods/lofi-j-tabs/icons/branch.svg").size(14).flex_none().text_color(t.dim))
        .child(div().flex_none().max_w(460).truncate().text_size(13).font_semibold().child(p.label ?? nameOf(p.path)))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(p.path))
        .when(Boolean(p.main), (el) => el.child(h_flex().flex_none().p(2).gap(2).rounded(7).border(1).border_color(t.border)
          .child(scope("work", "커밋 안 한 변경", "마지막 커밋 이후 바뀐 것"))
          .child(scope("branch", "브랜치 전체", `${p.main?.label} 에서 갈라진 뒤 바뀐 것 전부 (커밋 안 한 변경 포함)`))))
        .when(!p.on, (el) => el.child(this.codeButton(t, "wt-code", "이 worktree 를 code 로 열기", () => openInCode(p.path)).size(24)))
        .child(div().id("wt-close").size(24).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("닫기 (Esc)").on_click(() => closeOverlay(p.overlay))
          .child(svg("mods/lofi-j-tabs/icons/close.svg").size(14))))
      .child(h_flex().flex_1().min_h(0).w_full().items_start()
        .child(v_flex().w(340).h_full().flex_none().min_h(0).border_r(1).border_color(t.border).bg(t.chrome)
          .child(h_flex().h(30).flex_none().px(14).gap(8).items_center().text_size(11).text_color(t.dim)
            .child(div().font_semibold().child("CHANGES")).child(this.query.trim() ? `${shown.length}/${files.length}` : String(files.length)).child(div().flex_1())
            .child(div().text_color(t.ansi2).child(`+${add}`)).child(div().text_color(t.ansi1).child(`−${del}`)))
          .when(files.length > 0, (el) => el.child(this.searchBar(t).mt(0).mb(6)))
          .child(v_flex().id("wt-files").flex_1().min_h(0).px(6).pb(6).gap(1).overflow_y_scrollbar()
            .children(shown.slice(0, MAX_FILES).map((f) => this.fileRow(t, f)))
            .when(files.length > 0 && !shown.length, (el) => el.child(div().p(8).text_color(t.dim).child("맞는 파일이 없습니다")))
            .when(shown.length > MAX_FILES, (el) => el.child(div().p(8).text_color(t.dim).child(`앞의 ${MAX_FILES}개만 표시합니다`)))))
        .child(v_flex().flex_1().min_w(0).h_full().min_h(0)
          .child(h_flex().h(30).flex_none().px(14).items_center().border_b(1).border_color(t.border).text_color(t.muted)
            .child(div().flex_1().min_w(0).truncate().child(this.open ?? ""))
            .when(!empty, (el) => el.child(div().id("wt-find").size(20).flex_none().flex().items_center().justify_center().rounded(4)
              .text_color(this.finding ? t.accent : t.dim).cursor_pointer().hover((s) => s.bg(t.selected).text_color(t.accent))
              .tooltip("이 diff 에서 찾기 (⌘F)").on_click((_e, cx) => (this.finding ? this.closeFind(cx) : this.openFind(cx)))
              .child(svg("mods/lofi-j-chrome/icons/search.svg").size(13))))
            // A deleted file has nothing to open.
            .when(!p.on && files.some((f) => f.path === this.open && f.status !== "D"), (el) => el.child(
              this.codeButton(t, "wt-code-file", "이 파일을 code 로 열기", () => openInCode(p.path, this.open)))))
          .when(this.finding, (el) => el.child(this.findBar(t)))
          .child(div().flex_1().min_h(0).relative().bg(t.background).font_family(settings().font_family ?? "monospace").text_size(size)
            .when(Boolean(empty), (el) => el.child(div().p(14).text_size(12).text_color(this.error ? t.blocked : t.dim).child(empty)))
            .when(!empty, (el) => el
              .child(div().id("wt-diff-x").size_full().overflow_x_scrollbar()
                .child(div().w_full().min_w(Math.max(300, width)).h_full()
                  .child(v_virtual_list(`wt-diff-${this.open}`, this.rows.length, rowHeight(size), (i) => String(i),
                    (range) => this.rows.slice(range.start, range.end).map((r, i) => this.diffRow(t, r, size, range.start + i))).track_scroll(this.list).size_full())))
              .child(Scrollbar.vertical(`wt-diff-${this.open}`).viewport_from_layout().absolute().inset_0())))));
  }

  render() {
    const t = theme();
    return this.dialog ? this.dialogView(t) : this.panel(t);
  }
}
