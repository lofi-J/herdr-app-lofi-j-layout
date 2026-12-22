// Lofi-J todo: a small list under the clock. Kept in data/lofi-j-todo/todos.json
// in the Herdr home: outside mods/, so updating the layout never touches it.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Input, InputState } from "gpui-base";
import * as fs from "fs/promises";
import { theme, layout, settings, run, shared, setShared, appHome, readTextFile, writeTextFile, watchFolder, checking } from "herdr";
import { parse, commit, add, setDone, setText, remove } from "./store.js";

const CHECK = "mods/lofi-j-gitea/icons/check.svg";
const CLOSE = "mods/lofi-j-tabs/icons/close.svg";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}
// The sidebar's rail goes by its width, as in the lists below.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;
// Folded, only the header is left. Told by the real height, so dragging the line
// under it folds and unfolds too.
const HEADER = 28;
const FOLDED_BELOW = 60;
const SIZE_KEY = "lofi-j.todo.size"; // the size to unfold to
const ownSize = () => find(layout(), "todo")?.size;
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export default class Todo extends View {
  init(_props, cx) {
    this.dir = `${appHome()}/data/lofi-j-todo`;
    this.file = `${this.dir}/todos.json`;
    this.io = {
      read: () => readTextFile(this.file),
      write: (text, expected) => writeTextFile(this.file, text, expected),
    };
    this.items = [];
    this.height = null;   // px, known after the first layout
    this.queue = [];      // changes shown but not on disk yet
    this.saving = false;
    this.error = null;
    this.editing = null;  // { id, input }
    this.input = InputState.new({ placeholder: "할 일 추가" });
    this.input.on("submit", (_e, cx) => {
      const text = this.input.value().trim();
      if (!text) return;
      this.input.set_value("");
      this.change(add({ id: newId(), text, done: false, created: Date.now(), done_at: null }), cx);
    });
    cx.spawn(async (cx) => {
      await this.load(cx);
      if (!checking()) await this.watch(cx);
    });
  }

  async load(cx) {
    try {
      const { items } = parse(await this.io.read());
      if (this.queue.length) return; // the save under way brings its own result
      this.items = items;
      this.error = null;
    } catch (e) {
      this.error = `todos.json 을 읽지 못했습니다: ${e?.message ?? e}`;
    }
    cx.notify();
  }

  // Another window's changes, or an edit of the file itself.
  async watch(cx) {
    try {
      await fs.mkdir(this.dir, { recursive: true });
      for (;;) {
        await watchFolder(this.dir);
        await this.load(cx);
      }
    } catch (e) {
      console.log(`lofi-j-todo: not watching ${this.dir}: ${e?.message ?? e}`);
    }
  }

  change(fn, cx) {
    this.items = fn(this.items);
    this.queue.push(fn);
    cx.notify();
    this.save(cx);
  }

  save(cx) {
    if (this.saving) return;
    this.saving = true;
    cx.spawn(async (cx) => {
      try {
        await fs.mkdir(this.dir, { recursive: true });
        while (this.queue.length) {
          const items = await commit(this.io, this.queue[0]);
          this.queue.shift();
          this.items = this.queue.reduce((all, fn) => fn(all), items);
        }
        this.error = null;
      } catch (e) {
        // The change stays queued and shown; retry saves it.
        this.error = `저장하지 못했습니다: ${e?.message ?? e}`;
      }
      this.saving = false;
      cx.notify();
    });
  }

  folded() {
    return (this.height ?? ownSize()?.px ?? Infinity) < FOLDED_BELOW;
  }

  toggle() {
    if (this.folded()) {
      const size = shared(SIZE_KEY);
      run("layout.resize", { id: "todo", ...(size?.px ? { px: size.px } : { weight: size?.weight ?? 7 }) });
    } else {
      const size = ownSize();
      if (size) setShared(SIZE_KEY, size);
      run("layout.resize", { id: "todo", px: HEADER });
    }
  }

  retry(cx) {
    if (this.queue.length) this.save(cx);
    else cx.spawn(async (cx) => { await this.load(cx); });
  }

  edit(item, cx) {
    const input = InputState.new({ value: item.text });
    const session = { id: item.id, input };
    this.editing = session;
    const finish = (_e, cx) => {
      if (this.editing !== session) return; // submit, then the blur it causes
      this.editing = null;
      const text = input.value().trim();
      if (text && text !== item.text) this.change(setText(item.id, text), cx);
      else cx.notify();
    };
    input.on("submit", finish);
    input.on("blur", finish);
    input.focus();
    cx.notify();
  }

  row(t, item) {
    const editing = this.editing?.id === item.id ? this.editing : null;
    return h_flex().id(`todo-${item.id}`).w_full().flex_none().px(6).py(4).gap(8).items_start().rounded(6)
      .hover((s) => s.bg(t.hover))
      .child(div().id(`todo-check-${item.id}`).size(14).mt(2).flex_none().flex().items_center().justify_center()
        .rounded(4).border(1).border_color(item.done ? t.done : t.dim).cursor_pointer()
        .on_click((_e, cx) => this.change(setDone(item.id, !item.done, Date.now()), cx))
        .when(Boolean(item.done), (el) => el.child(svg(CHECK).size(10).text_color(t.done))))
      .child(editing
        ? div().flex_1().min_w(0)
          .on_key_down((e, cx) => { if (e.key === "escape") { this.editing = null; editing.input.blur(); cx.notify(); } })
          .child(Input.new(editing.input).w_full().text_size(12).text_color(t.foreground))
        : div().id(`todo-text-${item.id}`).flex_1().min_w(0).text_size(12).line_height("18px")
          .text_color(item.done ? t.dim : t.foreground)
          .on_click((_e, cx) => this.edit(item, cx)).child(item.text))
      .child(div().id(`todo-del-${item.id}`).size(18).flex_none().flex().items_center().justify_center().rounded(4)
        .text_color(t.dim).hover((s) => s.bg(t.selected).text_color(t.foreground)).tooltip("삭제")
        .on_click((_e, cx) => this.change(remove([item.id]), cx))
        .child(svg(CLOSE).size(11)));
  }

  render() {
    const t = theme();
    const open = this.items.filter((i) => !i.done), done = this.items.filter((i) => i.done);
    if (narrow()) {
      return v_flex().size_full().min_h(0).bg(t.chrome).items_center().pt(8).gap(4).text_size(11)
        .text_color(open.length ? t.foreground : t.dim)
        .child(svg(CHECK).size(14).text_color(t.dim)).child(String(open.length));
    }
    const folded = this.folded();
    const root = v_flex().id("todo-root").size_full().min_h(0).bg(t.chrome).text_size(13)
      .on_size_change((size, cx) => {
        const was = this.folded();
        this.height = size.height / (settings().zoom || 1);
        if (this.folded() !== was) cx.notify();
      })
      .child(h_flex().h(HEADER).flex_none().pl(6).pr(8).items_center().justify_between().text_size(10).text_color(t.dim)
        .child(h_flex().id("todo-toggle").h(20).px(6).gap(6).items_center().rounded(5).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(folded ? "펼치기" : "접기")
          .on_click(() => this.toggle())
          .child(div().font_semibold().child("TODO"))
          .when(!folded && open.length > 0, (el) => el.child(String(open.length))))
        .when(!folded && done.length > 0, (el) => el.child(div().id("todo-clear").px(6).h(20).flex().items_center().rounded(5)
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.change(remove(done.map((i) => i.id)), cx))
          .child(`완료 ${done.length}개 지우기`))));
    if (folded) return root;
    return root
      .child(h_flex().mx(8).mb(4).h(26).px(8).flex_none().items_center().rounded(6).border(1).border_color(t.border).bg(t.surface)
        .child(Input.new(this.input).flex_1().text_size(12).text_color(t.foreground)))
      .when(Boolean(this.error), (el) => el.child(div().id("todo-error").mx(8).mb(4).px(6).flex_none().text_size(11)
        .text_color(t.blocked).cursor_pointer().tooltip("다시 시도").on_click((_e, cx) => this.retry(cx))
        .child(`${this.error} (눌러서 다시 시도)`)))
      .child(v_flex().id("todo-list").flex_1().min_h(0).px(6).pb(6).gap(1).overflow_y_scrollbar().mode("always")
        .children([...open, ...done].map((i) => this.row(t, i))));
  }
}
