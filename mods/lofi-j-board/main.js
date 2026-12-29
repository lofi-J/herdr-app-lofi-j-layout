// The work-flow board of the focused terminal's project:
// ~/.claude/lofi-j-layout/<project>/board.md, rendered in a dialog and
// read again while it is open, so whoever writes the file updates the screen.
// "전체 보기" (or cmd+enter) switches between the dialog and the whole window.

import { View, div } from "gpui-kit";
import { v_flex, h_flex, TextView } from "gpui-base";
import { exec, focused, home, readTextFile, spaces, theme, props, closeOverlay } from "herdr";
import { FIND, prompt } from "./prompt.js";

export default class Board extends View {
  init(_props, cx) {
    this.root = `${home()}/.claude/lofi-j-layout`;
    this.path = null;
    this.cwd = null; // whose board `this.path` is
    this.text = undefined; // undefined: not read yet, null: no file
    this.full = false;
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.timer.every(1000, (cx) => this.load(cx));
    this.load(cx);
  }

  load(cx) {
    if (this.loading) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      let text = null, path = this.path;
      try {
        // Focus can move while this is open. A pane without a terminal has no
        // folder: then the space's.
        const cwd = focused()?.cwd ?? spaces().find((s) => s.active)?.folder ?? home();
        if (cwd !== this.cwd) {
          path = (await exec("sh", ["-c", FIND, "sh", cwd], { timeout: 10000 })).stdout.trim();
          this.cwd = cwd;
        }
      } catch { /* the last path stays */ }
      try { text = await readTextFile(path); } catch { /* not there */ }
      this.loading = false;
      if (text === this.text && path === this.path) return;
      this.text = text;
      this.path = path;
      cx.notify();
    });
  }

  toggleFull(cx) {
    this.full = !this.full;
    this.handle.focus();
    cx.notify();
  }

  // The button says "복사됨" for a moment.
  copy(which, text, cx) {
    cx.write_to_clipboard(text);
    this.copied = which;
    this.copies = (this.copies ?? 0) + 1;
    const mine = this.copies;
    cx.notify();
    cx.timer.after(1200, (cx) => {
      if (mine !== this.copies) return;
      this.copied = null;
      cx.notify();
    });
  }

  button(t, id, label, onClick) {
    return div().id(id).flex_none().px(8).h(22).rounded(5).flex().items_center().text_size(11)
      .bg(t.hover).text_color(t.muted).cursor_pointer()
      .hover((s) => s.text_color(t.foreground)).on_click(onClick).child(label);
  }

  render(cx) {
    const t = theme();
    const project = this.path?.split("/").at(-2);
    const overlay = props()?.overlay;
    const note = this.text === undefined ? "읽는 중…" : this.text === null ? `아직 이 프로젝트의 상태판이 없습니다: ${this.path}` : !this.text.trim() ? "파일이 비어 있습니다." : null;
    // The overlay is the whole window and draws nothing (mod.json): the dialog
    // is drawn here, so it can change size and still be the one cmd+shift+b closes.
    const sheet = v_flex()
      .id("board")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.keystroke !== "cmd-enter" || e.is_held) return;
        cx.stop_propagation();
        this.toggleFull(cx);
      })
      // A press on the sheet is not a press beside it.
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .when(this.full, (el) => el.size_full())
      .when(!this.full, (el) => el.w(1100).h(760).max_w_full().max_h_full().rounded(10).border_1().border_color(t.border).shadow_lg())
      .overflow_hidden()
      .bg(t.popover)
      .text_color(t.foreground)
      .text_size(13)
      .child(h_flex().flex_none().w_full().h(38).px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().flex_none().font_semibold().child(project ? `상태판 · ${project}` : "상태판"))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(project ? `~/.claude/lofi-j-layout/${project}/board.md` : ""))
        .child(this.button(t, "board-copy", this.copied === "path" ? "복사됨" : "경로 복사", (_e, cx) => this.path && this.copy("path", this.path, cx)))
        .child(this.button(t, "board-prompt", this.copied === "prompt" ? "복사됨" : "프롬프트 복사", (_e, cx) => this.copy("prompt", prompt(this.root), cx)))
        .when(Boolean(overlay), (el) => el
          .child(this.button(t, "board-full", this.full ? "작게 보기 (⌘↩)" : "전체 보기 (⌘↩)", (_e, cx) => this.toggleFull(cx)))
          .child(this.button(t, "board-close", "닫기 (esc)", () => closeOverlay(overlay)))))
      .child(div().flex_1().min_h(0).px(18).py(12)
        .child(note ? div().text_color(t.dim).child(note) : TextView.markdown("board-md", this.text).selectable().scrollable().raw_html(false).size_full()));
    return div().id("board-backdrop").size_full().flex().items_center().justify_center()
      .on_mouse_down("left", () => overlay && closeOverlay(overlay))
      .child(sheet);
  }
}
