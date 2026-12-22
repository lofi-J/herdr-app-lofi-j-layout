// Lofi-J Gitea: open pull requests and issues of the focused folder's repo,
// read with the Gitea CLI (`gt`, already logged in). Read-only: a click opens
// the PR or issue in the browser. Shown in the right panel (panel-gitea).
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, focused, spaces, home, theme, layout, checking } from "herdr";

const REFRESH_MS = 60_000;
const LIMIT = "30";
const PR_FIELDS = "number,title,draft,review_decision,mergeable,author,head,labels,updated_at,url";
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

// What to do next, for the failures a first install hits.
function explain(message) {
  if (/ENOENT|No such file|not found|cannot find|command not found|os error 2/i.test(message))
    return "gt (Gitea CLI) 를 찾지 못했습니다. https://gitea.com/gitea/cli 에서 설치하고 PATH 에 넣은 뒤 refresh 를 누르세요.";
  if (/401|403|unauthori[sz]ed|forbidden|not logged|no (auth|token|host)|login/i.test(message))
    return "gt 로그인이 필요합니다. 터미널에서 `gt auth login` 으로 이 저장소의 Gitea 주소와 access token 을 등록하세요. (" + message.split("\n")[0] + ")";
  return message;
}

const two = (n) => String(n).padStart(2, "0");
const clock = (at) => { const d = new Date(at); return `${two(d.getHours())}:${two(d.getMinutes())}`; };

export default class Gitea extends View {
  init(_props, cx) {
    this.prs = [];
    this.issues = [];
    this.repo = null;
    this.base = null;
    this.error = "";
    this.loading = false;
    this.at = 0;
    this.cwd = null;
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
      try {
        const top = await exec("git", ["-C", cwd, "rev-parse", "--show-toplevel"]);
        if (top.code !== 0) throw new Error("이 폴더는 git 저장소가 아닙니다");
        const root = top.stdout.trim();
        const origin = await exec("git", ["-C", root, "remote", "get-url", "origin"]);
        this.base = origin.code === 0 ? webBase(origin.stdout) : null;
        this.repo = this.base ? this.base.split("/").slice(-2).join("/") : root.split("/").pop();
        const [prs, issues] = await Promise.all([
          exec("gt", ["pr", "list", "-L", LIMIT, "--json", PR_FIELDS], { cwd: root, timeout: 20_000 }),
          exec("gt", ["issue", "list", "-L", LIMIT, "--json", ISSUE_FIELDS], { cwd: root, timeout: 20_000 }),
        ]);
        if (prs.code !== 0) throw new Error((prs.stderr || prs.stdout || "gt pr list failed").split("\n")[0]);
        if (issues.code !== 0) throw new Error((issues.stderr || issues.stdout || "gt issue list failed").split("\n")[0]);
        this.prs = parseList(prs.stdout);
        this.issues = parseList(issues.stdout);
        this.error = "";
      } catch (reason) {
        this.error = explain(String(reason?.message ?? reason)).slice(0, 300);
      } finally {
        this.loading = false;
        this.at = Date.now();
        cx.notify();
      }
    });
  }

  open(url) {
    if (url) exec("open", [url]).catch(() => {});
  }

  render(cx) {
    const t = theme();
    return v_flex().id("lofi-j-gitea-root").size_full().bg(t.surface).text_size(12)
      .child(this.header(t, cx))
      .child(div().id("lofi-j-gitea-scroll").flex_1().min_h(0).overflow_y_scrollbar()
        .child(v_flex().w_full().p(8).gap(10)
          .when(Boolean(this.error), (el) => el.child(div().p(8).rounded(6).bg(t.raised).text_color(t.blocked).child(this.error)))
          .child(this.section(t, "Pull requests", this.prs.length, this.prs.map((pr) => this.prRow(t, pr))))
          .child(this.section(t, "Issues", this.issues.length, this.issues.map((issue) => this.issueRow(t, issue))))));
  }

  header(t, cx) {
    const status = this.loading ? "불러오는 중…" : this.at ? `updated ${clock(this.at)}` : "";
    return h_flex().flex_none().w_full().h(30).px(9).items_center().justify_between().bg(t.surface).border_b(1).border_color(t.border)
      .child(h_flex().min_w(0).items_center().gap(6)
        .child(div().w(6).h(6).rounded_full().bg(this.error ? t.blocked : this.loading ? t.working : t.done))
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Gitea"))
        .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(this.repo ?? "")))
      .child(h_flex().items_center().gap(6)
        .child(div().text_size(11).text_color(t.dim).child(status))
        .child(h_flex().id("lofi-j-gitea-refresh").items_center().gap(4).px(7).py(2).rounded(5).text_size(11)
          .text_color(t.done).bg(`${t.done}1a`).cursor_pointer()
          .hover((x) => x.bg(`${t.done}33`))
          .on_click((_e, clickCx) => { this.at = 0; this.load(clickCx); })
          .child(svg("mods/lofi-j-gitea/icons/refresh.svg").size(12))
          .child("refresh")));
  }

  section(t, title, count, rows) {
    return v_flex().w_full().gap(4)
      .child(h_flex().items_center().gap(6).px(2)
        .child(div().text_size(11).font_semibold().text_color(t.muted).child(title.toUpperCase()))
        .child(div().px(5).rounded(4).bg(t.raised).text_size(11).text_color(t.dim).child(String(count))))
      .when(rows.length === 0, (el) => el.child(div().px(2).text_size(12).text_color(t.dim).child(this.loading ? "…" : "없음")))
      .children(rows);
  }

  chip(t, text, color) {
    return div().px(5).rounded(3).border_1().border_color(color).text_size(10).line_height("14px").font_weight(300).text_color(color).child(text);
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
    const state = pr.draft ? ["Draft", t.dim]
      : pr.mergeable === false ? ["Conflict", t.blocked]
      : pr.review_decision === "APPROVED" ? ["Approved", t.done]
      : pr.review_decision === "CHANGES_REQUESTED" ? ["Changes requested", t.blocked]
      : ["Review", t.working];
    return this.card(t, `lofi-j-gitea-pr-${pr.number}`, link(this.base, pr, "pulls"), [
      h_flex().w_full().items_center().gap(6)
        .child(div().font_medium().text_color(t.muted).child(`#${pr.number}`))
        .child(this.chip(t, state[0], state[1]))
        .child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(ago(pr.updated_at))),
      div().w_full().whitespace_normal().text_color(t.foreground).child(pr.title ?? ""),
      h_flex().w_full().min_w(0).items_center().gap(6).text_size(11).text_color(t.dim)
        .child(div().flex_none().child(pr.author ?? ""))
        .child(div().min_w(0).truncate().child(pr.head ?? "")),
      ...((pr.labels ?? []).length ? [h_flex().w_full().flex_wrap().items_center().gap(8).children(this.labels(t, pr))] : []),
    ]);
  }

  issueRow(t, issue) {
    const meta = [issue.milestone?.title, ...(issue.assignees ?? []).map((a) => (typeof a === "string" ? a : a?.login ?? a?.username))].filter(Boolean);
    return this.card(t, `lofi-j-gitea-issue-${issue.number}`, link(this.base, issue, "issues"), [
      h_flex().w_full().items_center().gap(6)
        .child(div().font_medium().text_color(t.muted).child(`#${issue.number}`))
        .child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(ago(issue.updated_at))),
      div().w_full().whitespace_normal().text_color(t.foreground).child(issue.title ?? ""),
      h_flex().w_full().flex_wrap().items_center().gap(8)
        .children(this.labels(t, issue))
        .when(meta.length > 0, (el) => el.child(div().text_size(11).text_color(t.dim).child(meta.join(" · ")))),
    ]);
  }
}
