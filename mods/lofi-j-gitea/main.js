// Lofi-J Gitea: open pull requests and issues of the focused folder's repo,
// read with the Gitea CLI (`gt`, already logged in). Read-only: a click opens
// the PR or issue in the browser. Shown in the right panel (panel-gitea).
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, Avatar, AvatarImage, Input, InputState } from "gpui-base";
import { exec, focused, spaces, home, theme, layout, checking, settings, appHome, shared, setShared } from "herdr";

const REFRESH_MS = 60_000;
const LIMIT = "30";
const PR_FIELDS = "number,title,draft,review_decision,mergeable,author,assignees,head,labels,updated_at,url";
const ISSUE_FIELDS = "number,title,labels,milestone,assignees,updated_at,url";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The panel shows only while its column is open and this stack child is picked.
function panelShown() {
  const root = layout();
  const panel = find(root, "panel"), stack = find(root, "panel-body");
  return Boolean(panel) && !panel.hidden && stack?.active === "panel-gitea";
}

// gt prints the JSON array, then sometimes "more results available" on stderr.
function parseList(text) {
  const s = String(text ?? "");
  const start = s.indexOf("["), end = s.lastIndexOf("]");
  if (start < 0 || end < start) return [];
  return JSON.parse(s.slice(start, end + 1));
}

function parseItem(text) {
  const s = String(text ?? "");
  return JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1));
}

// "#1978", "1978" -> "1978"; "" for nothing typed, null for anything else.
function wanted(text) {
  const s = text.trim().replace(/^#/, "");
  if (!s) return "";
  return /^\d+$/.test(s) ? s.replace(/^0+/, "") || null : null;
}

// https://host/owner/repo from the origin remote (credentials dropped). The
// API's own urls name the server's internal address, so links use this one.
function webBase(remote) {
  let r = String(remote ?? "").trim();
  const ssh = /^[^@]+@([^:]+):(.+)$/.exec(r);
  if (ssh && !r.includes("://")) r = `https://${ssh[1]}/${ssh[2]}`;
  r = r.replace(/^ssh:\/\/[^@]+@/, "https://").replace(/\/\/[^@/]+@/, "//").replace(/\.git$/, "");
  return /^https?:\/\//.test(r) ? r : null;
}

function link(base, item, kind) {
  if (base) return `${base}/${kind}/${item.number}`;
  return item.url;
}

function ago(iso) {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

// Hosts that are never Gitea: a repo there is "nothing to show", not a failure.
const NOT_GITEA = /(^|\.)(github\.com|gitlab\.com|bitbucket\.org)$/i;

// The panel is in one of: loading (first read), none (this folder has no Gitea
// repo: neutral), setup (gt is missing or not logged in: amber), error (gt or
// the network failed: red), ready (lists, maybe empty).
function none(title, detail) { return { kind: "none", title, detail }; }
function failure(message, host) {
  const first = String(message ?? "").split("\n").find((l) => l.trim()) ?? "";
  if (/ENOENT|No such file|command not found|os error 2|cannot find/i.test(first))
    return { kind: "setup", title: "gt (Gitea CLI) 가 없습니다", detail: "https://gitea.com/gitea/cli 에서 설치하고 PATH 에 넣은 뒤 refresh 를 누르세요.", hint: "gt --version" };
  if (/repository required/i.test(first))
    return none("원격 저장소가 없습니다", "이 저장소에는 origin 이 없어 Gitea 에서 PR · 이슈를 찾을 수 없습니다.");
  if (/no account for|not logged|401|unauthori[sz]ed|token/i.test(first))
    return { kind: "setup", title: "gt 로그인이 필요합니다", detail: `${host ?? "이 Gitea"} 에 로그인된 계정이 없습니다. 터미널에서 로그인한 뒤 refresh 를 누르세요.`, hint: host ? `gt auth login --host ${host}` : "gt auth login" };
  if (/403|forbidden/i.test(first))
    return { kind: "setup", title: "권한이 없습니다", detail: "access token 에 read:repository · read:issue 권한이 있는지 확인하세요.", hint: first };
  return { kind: "error", title: "불러오지 못했습니다", detail: first || "알 수 없는 오류", hint: null };
}

// Profile pictures: fetched once per person into the Herdr home (image() only
// draws files there), under data/ so saving them never reloads a mod.
const AVATAR_DIR = "data/lofi-j-gitea/avatars";
const safe = (s) => String(s).replace(/[^A-Za-z0-9._-]/g, "_");
const loginOf = (a) => (typeof a === "string" ? a : a?.login ?? a?.username);

// Folded sections by title, kept across restarts.
const FOLDED_KEY = "lofi-j.gitea.folded";
const foldedSections = () => shared(FOLDED_KEY) ?? {};

const two = (n) => String(n).padStart(2, "0");
const clock = (at) => { const d = new Date(at); return `${two(d.getHours())}:${two(d.getMinutes())}`; };

export default class Gitea extends View {
  init(_props, cx) {
    this.prs = [];
    this.issues = [];
    this.repo = null;
    this.base = null;
    this.state = { kind: "loading" };
    this.loading = false;
    this.at = 0;
    this.cwd = null;
    this.avatars = {};      // "host/login" -> path under the Herdr home, once on disk
    this.avatarUrls = {};   // "host/login" -> avatar_url, from the repo's assignees
    this.avatarRepos = new Set();
    this.root = null;
    this.found = null;      // { root, number, kind: "pr" | "issue" | "missing" | "error", item | detail }
    this.lookups = 0;       // the newest lookup wins
    this.query = "";
    this.input = InputState.new({ placeholder: "번호로 PR · 이슈 검색" });
    this.input.on("change", (_e, cx) => {
      this.query = this.input.value();
      const q = this.query;
      // Wait for the typing to stop before asking the server.
      cx.timer.after(350, (cx) => { if (this.query === q) this.lookup(cx); });
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.lookup(cx));
    if (checking()) return;
    cx.timer.every(3000, (cx) => {
      if (!panelShown()) return;
      const cwd = this.folder();
      if (cwd !== this.cwd || Date.now() - this.at > REFRESH_MS) this.load(cx);
    });
  }

  folder() {
    return focused()?.cwd ?? spaces().find((s) => s.active)?.folder ?? home();
  }

  load(cx) {
    if (this.loading) return;
    this.loading = true;
    const cwd = this.folder();
    this.cwd = cwd;
    cx.notify();
    cx.spawn(async (cx) => {
      let next = null, host = null;
      try {
        const top = await exec("git", ["-C", cwd, "rev-parse", "--show-toplevel"]);
        if (top.code !== 0) {
          this.repo = cwd.split("/").filter(Boolean).pop() ?? cwd;
          this.base = null;
          next = none("git 저장소가 아닌 폴더입니다", "Gitea 저장소 안에 있는 터미널을 고르면 그 저장소의 PR · 이슈가 보입니다.");
          return;
        }
        const root = top.stdout.trim();
        this.root = root;
        const origin = await exec("git", ["-C", root, "remote", "get-url", "origin"]);
        this.base = origin.code === 0 ? webBase(origin.stdout) : null;
        this.repo = this.base ? this.base.split("/").slice(-2).join("/") : root.split("/").pop();
        host = this.base ? this.base.split("/")[2] : null;
        if (origin.code !== 0) { next = none("원격 저장소가 없습니다", "이 저장소에는 origin 이 없어 Gitea 에서 PR · 이슈를 찾을 수 없습니다."); return; }
        if (host && NOT_GITEA.test(host.split(":")[0])) { next = none("Gitea 저장소가 아닙니다", `origin 이 ${host.split(":")[0]} 를 가리킵니다. 이 패널은 Gitea 저장소만 보여 줍니다.`); return; }
        const [prs, issues] = await Promise.all([
          exec("gt", ["pr", "list", "-L", LIMIT, "--json", PR_FIELDS], { cwd: root, timeout: 20_000 }),
          exec("gt", ["issue", "list", "-L", LIMIT, "--json", ISSUE_FIELDS], { cwd: root, timeout: 20_000 }),
        ]);
        const bad = [prs, issues].find((r) => r.code !== 0 || /^\s*Error:/m.test(r.stderr ?? ""));
        if (bad && !String(bad.stdout ?? "").includes("[")) { next = failure(bad.stderr || bad.stdout, host); return; }
        this.prs = parseList(prs.stdout);
        this.issues = parseList(issues.stdout);
        next = { kind: "ready" };
        await this.fetchAvatars(root, host);
      } catch (reason) {
        next = failure(reason?.message ?? reason, host);
      } finally {
        // A folder with nothing to show drops the last repo's lists.
        if (next && next.kind !== "ready") { this.prs = []; this.issues = []; }
        if (next) this.state = next;
        this.loading = false;
        this.at = Date.now();
        // Another repo, or newer data: the number is looked up again.
        if (this.state.kind === "ready") this.lookup(cx, true);
        cx.notify();
      }
    });
  }

  // A number the lists don't have (closed, or past the first ones): asked of the
  // server. PRs and issues share their numbers, and Gitea's issue says if it's a PR.
  lookup(cx, again = false) {
    const number = wanted(this.query), root = this.root;
    const ticket = ++this.lookups;
    const listed = [...this.prs, ...this.issues].some((x) => String(x.number) === number);
    if (!number || !root || this.state.kind !== "ready" || listed) return;
    const known = this.found?.root === root && this.found.number === number;
    if (known && !again && this.found.kind !== "error") return;
    if (!known) this.found = null;
    cx.notify();
    cx.spawn(async (cx) => {
      const host = this.base ? this.base.split("/")[2] : null;
      const gt = async (args) => {
        const r = await exec("gt", args, { cwd: root, timeout: 20_000 });
        if (r.code !== 0) throw new Error(r.stderr || r.stdout);
        return parseItem(r.stdout);
      };
      let found;
      try {
        const kind = (await gt(["api", `repos/{owner}/{repo}/issues/${number}`])).pull_request ? "pr" : "issue";
        const item = await gt([kind, "view", number, "--json", `${kind === "pr" ? PR_FIELDS : ISSUE_FIELDS},state`]);
        found = { root, number, kind, item };
      } catch (reason) {
        const message = String(reason?.message ?? reason);
        found = /HTTP 404/.test(message) ? { root, number, kind: "missing" }
          : { root, number, kind: "error", detail: failure(message, host).title };
      }
      if (ticket !== this.lookups) return;
      this.found = found;
      cx.notify();
      if (found.item) { await this.fetchAvatars(root, host); cx.notify(); }
    });
  }

  clearSearch(cx) {
    this.input.set_value("");
    this.query = "";
    this.found = null;
    this.lookups++;
    cx.notify();
  }

  // One `gt api …/assignees` per repo gives every assignable person's picture;
  // each picture is downloaded once and kept. Failures just leave the icon.
  async fetchAvatars(root, host) {
    if (!host) return;
    const items = [...this.prs, ...this.issues, ...(this.found?.item ? [this.found.item] : [])];
    const people = new Set([
      ...items.flatMap((x) => (x.assignees ?? []).map(loginOf)),
      ...items.map((x) => loginOf(x.author)),
    ].filter(Boolean));
    const missing = [...people].filter((l) => !this.avatars[`${host}/${l}`]);
    if (!missing.length) return;
    try {
      if (!this.avatarRepos.has(root) || missing.some((l) => !this.avatarUrls[`${host}/${l}`])) {
        this.avatarRepos.add(root);
        const r = await exec("gt", ["api", "repos/{owner}/{repo}/assignees"], { cwd: root, timeout: 15_000 });
        if (r.code === 0) for (const u of parseList(r.stdout)) if (u?.login && u.avatar_url) this.avatarUrls[`${host}/${u.login}`] = u.avatar_url;
      }
      // Authors who can't be assigned aren't in that list: ask for them one by one.
      for (const login of missing) {
        if (this.avatarUrls[`${host}/${login}`]) continue;
        const u = await exec("gt", ["api", `users/${encodeURIComponent(login)}`], { cwd: root, timeout: 10_000 });
        if (u.code !== 0) continue;
        try { const j = JSON.parse(u.stdout); if (j?.avatar_url) this.avatarUrls[`${host}/${login}`] = j.avatar_url; } catch {}
      }
      const dir = `${appHome()}/${AVATAR_DIR}`;
      await exec("mkdir", ["-p", dir]);
      for (const login of missing) {
        const key = `${host}/${login}`, url = this.avatarUrls[key];
        if (!url) continue;
        const name = `${safe(host)}-${safe(login)}.png`;
        const have = await exec("test", ["-s", `${dir}/${name}`]);
        const got = have.code === 0 ? have
          : await exec("curl", ["-fsSL", "--max-time", "10", "-o", `${dir}/${name}`, `${url}${url.includes("?") ? "&" : "?"}size=64`]);
        if (got.code === 0) this.avatars[key] = `${AVATAR_DIR}/${name}`;
      }
    } catch {
      // No picture: the person icon stays.
    }
  }

  open(url) {
    if (url) exec("open", [url]).catch(() => {});
  }

  render(cx) {
    const t = theme();
    return v_flex().id("lofi-j-gitea-root").size_full().bg(t.surface).text_size(12)
      .child(this.header(t, cx))
      .when(this.state.kind === "ready", (el) => el.child(this.searchBar(t)))
      .child(div().id("lofi-j-gitea-scroll").flex_1().min_h(0).overflow_y_scrollbar()
        .child(this.state.kind === "ready"
          ? wanted(this.query) !== "" ? this.results(t) : v_flex().w_full().p(8).gap(10)
            .child(this.section(t, "Pull requests", this.prs.map((pr) => this.prRow(t, pr)), "열린 PR 이 없습니다"))
            .child(this.section(t, "Issues", this.issues.map((issue) => this.issueRow(t, issue)), "열린 이슈가 없습니다"))
          // The first read shows only in the refresh button's spinner.
          : this.state.kind === "loading" ? div() : this.notice(t)));
  }

  header(t, cx) {
    const reading = this.loading || this.state.kind === "loading"; // or about to
    const status = this.at ? `updated ${clock(this.at)}` : "";
    return h_flex().flex_none().w_full().h(30).px(9).items_center().justify_between().bg(t.surface).border_b(1).border_color(t.border)
      .child(h_flex().min_w(0).items_center().gap(6)
        .child(div().w(6).h(6).rounded_full().bg(reading ? t.working
          : this.state.kind === "error" ? t.blocked
          : this.state.kind === "setup" ? (t.ansi3 ?? "#e5e510")
          : this.state.kind === "none" ? t.dim : t.done))
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Gitea"))
        .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(this.repo ?? "")))
      .child(h_flex().items_center().gap(6)
        .child(div().text_size(11).text_color(t.dim).child(status))
        .child(h_flex().id("lofi-j-gitea-refresh").items_center().gap(4).px(7).py(2).rounded(5).text_size(11)
          .text_color(t.done).bg(`${t.done}1a`).cursor_pointer()
          .hover((x) => x.bg(`${t.done}33`))
          .on_click((_e, clickCx) => this.load(clickCx))
          // The same size either way, so the header doesn't move while it loads.
          .child(reading ? svg("mods/workspace-chrome/spinner.svg").size(12).spin(900)
            : svg("mods/lofi-j-gitea/icons/refresh.svg").size(12))
          .child("refresh")));
  }

  searchBar(t) {
    return h_flex().flex_none().mx(8).mt(8).h(28).px(8).gap(6).items_center().rounded(6).border(1).border_color(t.border)
      .on_key_down((e, cx) => { if (e.key === "escape" && this.query) this.clearSearch(cx); })
      .child(svg("mods/lofi-j-chrome/icons/search.svg").size(12).flex_none().text_color(t.dim))
      .child(Input.new(this.input).flex_1().text_size(12).text_color(t.foreground))
      .when(this.query.length > 0, (el) => el.child(div().id("lofi-j-gitea-search-clear").size(18).flex_none()
        .flex().items_center().justify_center().rounded(4).text_color(t.dim).tooltip("검색 지우기")
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => this.clearSearch(cx))
        .child(svg("mods/lofi-j-tabs/icons/close.svg").size(11))));
  }

  // The number itself first, then listed ones that start with it. Folding
  // doesn't apply: a match is always shown.
  results(t) {
    const number = wanted(this.query);
    const line = (text, color = t.dim) => div().w_full().px(4).text_size(12).text_color(color).child(text);
    const box = v_flex().w_full().p(8).gap(10);
    if (number === null) return box.child(line("숫자만 입력하세요. 예: 1978 또는 #1978"));
    const match = (list) => list.filter((x) => String(x.number).startsWith(number))
      .sort((a, b) => (String(b.number) === number) - (String(a.number) === number));
    const prs = match(this.prs), issues = match(this.issues);
    const listed = [...prs, ...issues].some((x) => String(x.number) === number);
    const found = !listed && this.found?.root === this.root && this.found.number === number ? this.found : null;
    if (found?.kind === "pr") prs.unshift(found.item);
    if (found?.kind === "issue") issues.unshift(found.item);
    const group = (title, rows) => v_flex().w_full().gap(4)
      .child(div().px(4).text_size(11).font_semibold().text_color(t.muted).child(title)).children(rows);
    const groups = [
      ...(prs.length ? [group("PULL REQUESTS", prs.map((x) => this.prRow(t, x)))] : []),
      ...(issues.length ? [group("ISSUES", issues.map((x) => this.issueRow(t, x)))] : []),
    ];
    if (String(issues[0]?.number) === number) groups.reverse();
    return box
      .when(!listed && !found, (el) => el.child(line(`#${number} 찾는 중…`)))
      .when(found?.kind === "missing", (el) => el.child(line(`#${number} 번 PR · 이슈가 없습니다`)))
      .when(found?.kind === "error", (el) => el.child(line(`#${number}: ${found?.detail} (Enter 로 다시 시도)`, t.blocked)))
      .children(groups);
  }

  // The title is a button: folded, only it and the count are left.
  section(t, title, rows, empty) {
    const folded = Boolean(foldedSections()[title]);
    const header = h_flex().w_full().child(
      h_flex().id(`gitea-fold-${title}`).h(20).px(4).gap(6).items_center().rounded(5).cursor_pointer()
        .hover((s) => s.bg(t.hover)).tooltip(folded ? "펼치기" : "접기")
        .on_click((_e, cx) => {
          setShared(FOLDED_KEY, { ...foldedSections(), [title]: !folded });
          cx.notify();
        })
        .child(div().text_size(11).font_semibold().text_color(t.muted).child(title.toUpperCase()))
        .child(div().px(5).rounded(4).bg(t.raised).text_size(11).text_color(t.dim).child(String(rows.length))));
    if (folded) return header;
    return v_flex().w_full().gap(4)
      .child(header)
      .when(rows.length === 0, (el) => el.child(
        h_flex().w_full().items_center().gap(6).p(8).rounded(6).border_1().border_color(t.border)
          .child(svg("mods/lofi-j-gitea/icons/check.svg").size(12).text_color(t.dim))
          .child(div().text_size(12).text_color(t.dim).child(empty))))
      .children(rows);
  }

  // Everything but the lists: one centred card, its colour saying what kind.
  notice(t) {
    const s = this.state;
    const look = {
      none: { icon: "folder", color: t.dim },
      setup: { icon: "key", color: t.ansi3 ?? "#e5e510" },
      error: { icon: "alert", color: t.blocked },
    }[s.kind] ?? { icon: "alert", color: t.blocked };
    const title = s.title ?? look.title, detail = s.detail ?? look.detail;
    return v_flex().w_full().p(8).child(
      v_flex().w_full().items_center().gap(8).px(14).py(20).rounded(8)
        .bg(s.kind === "none" ? "#00000000" : `${look.color}14`)
        .border_1().border_color(s.kind === "none" ? t.border : `${look.color}66`)
        .child(svg(`mods/lofi-j-gitea/icons/${look.icon}.svg`).size(22).text_color(look.color))
        .child(div().text_size(13).font_semibold().text_color(s.kind === "none" ? t.muted : look.color).child(title))
        .when(Boolean(detail), (el) => el.child(div().w_full().whitespace_normal().text_center().text_size(12).text_color(t.dim).child(detail)))
        .when(Boolean(s.hint), (el) => el.child(div().px(8).py(3).rounded(5).bg(t.raised).font_family(settings().font_family ?? "monospace").text_size(11).text_color(t.muted).child(s.hint)))
        .when(s.kind === "error", (el) => el.child(div().text_size(11).text_color(t.dim).child("refresh 로 다시 시도할 수 있습니다"))));
  }

  chip(t, text, color) {
    return div().px(5).rounded(3).border_1().border_color(color).text_size(10).line_height("14px").font_weight(300).text_color(color).child(text);
  }

  // A person: a small round picture (or the person icon until it is on disk)
  // and the name.
  person(t, name) {
    const host = this.base ? this.base.split("/")[2] : "";
    const path = this.avatars[`${host}/${name}`];
    const face = path
      ? Avatar.new().w(14).h(14).rounded_full().overflow_hidden().bg(t.selected).image(AvatarImage.new(path).size_full().rounded_full())
      : div().w(14).h(14).rounded_full().bg(t.selected).flex().items_center().justify_center()
        .child(svg("mods/lofi-j-gitea/icons/user.svg").size(10).text_color(t.muted));
    return h_flex().flex_none().items_center().gap(4).child(face).child(div().text_size(11).text_color(t.muted).child(name));
  }

  // Who it is assigned to, or nothing when unassigned.
  assignees(t, item) {
    const names = (item.assignees ?? []).map(loginOf).filter(Boolean);
    if (!names.length) return null;
    return h_flex().flex_none().items_center().gap(8).children(names.map((name) => this.person(t, name)));
  }

  labels(t, item) {
    return (item.labels ?? []).map((l) => h_flex().items_center().gap(4)
      .child(div().w(7).h(7).rounded_full().bg(`#${l.color || "888888"}`))
      .child(div().text_size(11).text_color(t.dim).child(l.name)));
  }

  card(t, id, url, children) {
    return v_flex().id(id).w_full().gap(4).p(8).rounded(6).bg(t.raised).cursor_pointer()
      .hover((x) => x.bg(t.hover))
      .on_click(() => this.open(url))
      .children(children);
  }

  prRow(t, pr) {
    const state = pr.state === "merged" ? ["Merged", t.ansi5 ?? t.accent]
      : pr.state === "closed" ? ["Closed", t.blocked]
      : pr.draft ? ["Draft", t.dim]
      : pr.mergeable === false ? ["Conflict", t.blocked]
      : pr.review_decision === "APPROVED" ? ["Approved", t.done]
      : pr.review_decision === "CHANGES_REQUESTED" ? ["Changes requested", t.blocked]
      : ["Review", t.working];
    return this.card(t, `lofi-j-gitea-pr-${pr.number}`, link(this.base, pr, "pulls"), [
      h_flex().w_full().items_center().gap(6)
        .child(div().font_medium().text_color(t.muted).child(`#${pr.number}`))
        .child(this.chip(t, state[0], state[1]))
        .when(Boolean(this.assignees(t, pr)), (el) => el.child(this.assignees(t, pr)))
        .child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(ago(pr.updated_at))),
      div().w_full().whitespace_normal().text_color(t.foreground).child(pr.title ?? ""),
      h_flex().w_full().min_w(0).items_center().gap(6).text_size(11).text_color(t.dim)
        .when(Boolean(loginOf(pr.author)), (el) => el.child(this.person(t, loginOf(pr.author))))
        .child(div().min_w(0).truncate().child(pr.head ?? "")),
      ...((pr.labels ?? []).length ? [h_flex().w_full().flex_wrap().items_center().gap(8).children(this.labels(t, pr))] : []),
    ]);
  }

  issueRow(t, issue) {
    const meta = [issue.milestone?.title].filter(Boolean);
    const who = this.assignees(t, issue);
    return this.card(t, `lofi-j-gitea-issue-${issue.number}`, link(this.base, issue, "issues"), [
      h_flex().w_full().items_center().gap(6)
        .child(div().font_medium().text_color(t.muted).child(`#${issue.number}`))
        .when(issue.state === "closed", (el) => el.child(this.chip(t, "Closed", t.dim)))
        .when(Boolean(who), (el) => el.child(who))
        .child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(ago(issue.updated_at))),
      div().w_full().whitespace_normal().text_color(t.foreground).child(issue.title ?? ""),
      h_flex().w_full().flex_wrap().items_center().gap(8)
        .children(this.labels(t, issue))
        .when(meta.length > 0, (el) => el.child(div().text_size(11).text_color(t.dim).child(meta.join(" · ")))),
    ]);
  }
}
