// What one of Claude Code's own sub-agents is doing: its log, read while this is
// open. It has no terminal, so this stands in for its screen. Read only.
// props: { log, name, model, parent: its parent's pane }

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { exec, props, run, theme, closeOverlay } from "herdr";
import { rows } from "./log.js";

const READ = `head -n 1 "$1" | head -c 20000; printf '\\n@@tail\\n'; tail -c 600000 "$1"; printf '\\n@@meta\\n'; cat "\${1%.jsonl}.meta.json"`;

export default class SubAgent extends View {
  init(_props, cx) {
    this.rows = null;
    this.status = "working";
    this.seen = "";
    this.scroll = ScrollHandle.new();
    cx.timer.every(1500, (cx) => this.load(cx));
    this.load(cx);
  }

  load(cx) {
    if (this.loading || !props()?.log) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const { stdout } = await exec("sh", ["-c", READ, "sh", props().log], { timeout: 10000 });
        if (stdout === this.seen) return;
        this.seen = stdout;
        const [head, rest = ""] = stdout.split("\n@@tail\n");
        const [tail, meta = ""] = rest.split("\n@@meta\n");
        // Follow the end, unless the person has scrolled up to read.
        const s = this.scroll;
        const atEnd = !this.rows || s.offset().y + s.viewport_size().height >= s.content_size().height - 40;
        this.rows = rows(head, tail);
        try {
          const m = JSON.parse(meta);
          this.status = m.stoppedByUser ? "stopped" : m.finished ? "finished" : "working";
        } catch { /* half written: the last state stays */ }
        if (atEnd && this.rows.length) s.scroll_to_item(this.rows.length - 1);
        cx.notify();
      } catch { /* the last rows stay */ } finally { this.loading = false; }
    });
  }

  row(t, r) {
    const box = div().w_full().flex_none().py(3);
    if (r.kind === "task") return box.mb(6).p(10).rounded(6).bg(t.raised).text_color(t.muted).child(r.text);
    if (r.kind === "say") return box.py(6).text_color(t.foreground).child(r.text);
    if (r.kind === "tool") return box.text_color(t.accent).text_size(12).child(`› ${r.text}`);
    return box.pl(14).text_size(11).text_color(r.kind === "error" ? t.blocked : t.dim).child(r.text);
  }

  button(t, id, label, onClick) {
    return div().id(id).flex_none().px(8).h(22).rounded(5).flex().items_center().text_size(11)
      .bg(t.hover).text_color(t.muted).cursor_pointer()
      .hover((s) => s.text_color(t.foreground)).on_click(onClick).child(label);
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    return v_flex()
      .size_full()
      .bg(t.popover)
      .text_size(12.5)
      .child(h_flex().flex_none().w_full().h(38).px(12).gap(8).items_center().border_b(1).border_color(t.border)
        .child(this.status === "working"
          ? svg("mods/workspace-chrome/spinner.svg").size(13).flex_none().text_color(t.working).spin(900)
          : svg(`mods/workspace-chrome/${this.status === "finished" ? "check" : "chevron-right"}.svg`).size(13).flex_none().text_color(this.status === "finished" ? t.done : t.dim))
        .child(div().min_w(0).truncate().font_semibold().text_color(t.foreground).child(p.name ?? "sub-agent"))
        .child(div().flex_none().text_size(11).text_color(t.dim).child([p.model, this.status].filter(Boolean).join(" · ")))
        .child(div().flex_1())
        .child(this.button(t, "sa-parent", "Go to parent", () => { run("pane.focus", { pane: p.parent }); closeOverlay(p.overlay); }))
        .child(this.button(t, "sa-close", "Close (esc)", () => closeOverlay(p.overlay))))
      .child(div().id("sa-log").flex_1().min_h(0).px(14).py(10).overflow_y_scrollbar().track_scroll(this.scroll)
        .children(this.rows ? this.rows.map((r) => this.row(t, r)) : [div().text_color(t.dim).child("reading…")]));
  }
}
