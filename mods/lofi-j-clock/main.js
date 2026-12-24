// Lofi-J clock: a digital one at the top of the sidebar. The time (HH:MM:SS) in
// seven-segment digits at the right, unlit segments faint; the date
// (YYYY.MM.DD 曜) in small text at the left.
import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme } from "herdr";

const DAYS = ["日", "月", "火", "水", "木", "金", "土"];
// Lit segments of each digit: top, upper left, upper right, middle, lower left,
// lower right, bottom.
const LIT = ["1110111", "0010010", "1011101", "1011011", "0111010", "1101011", "1101111", "1010010", "1111111", "1111011"];
const PAD_X = 12;
const DIGIT = { width: 11, height: 17 }, STROKE = 2, GAP = 3;
const NARROW = 220; // under this width only the time shows
const RAIL = 116; // and under this one, the folded sidebar, nothing does
const two = (n) => String(n).padStart(2, "0");
const now = () => {
  const d = new Date();
  return {
    date: `${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())} ${DAYS[d.getDay()]}`,
    time: `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`,
  };
};

export default class Clock extends View {
  init(_props, cx) {
    this.size = { width: 256, height: 28 };
    this.now = now();
    cx.timer.every(1000, (cx) => {
      const t = now();
      if (t.time !== this.now.time) { this.now = t; cx.notify(); }
    });
  }

  digit(n, w, h, color) {
    const b = STROKE, half = (h - b) / 2, v = half - b;
    // A 1 has no top or bottom bar, so its uprights reach the edges: as tall as the rest.
    const end = n === 1 ? b : 0;
    // left, top, width, height of each segment, in LIT's order
    const boxes = [
      [b, 0, w - 2 * b, b], [0, b, b, v], [w - b, b - end, b, v + end], [b, half, w - 2 * b, b],
      [0, half + b, b, v], [w - b, half + b, b, v + end], [b, h - b, w - 2 * b, b],
    ];
    return div().relative().flex_none().w(w).h(h).children(boxes.map(([x, y, bw, bh], i) =>
      div().absolute().left(x).top(y).w(bw).h(bh).rounded(1).bg(color).opacity(LIT[n][i] === "1" ? 1 : 0.08)));
  }

  colon(w, h, color) {
    const dot = (y) => div().absolute().left(0).top(y).size(w).rounded(1).bg(color);
    return div().relative().flex_none().w(w).h(h).child(dot(h * 0.28 - w / 2)).child(dot(h * 0.72 - w / 2));
  }

  render() {
    if (this.size.width < RAIL) return div().id("lofi-j-clock").size_full().bg(theme().chrome).on_size_change((size, cx) => { this.size = size; cx.notify(); });
    const t = theme(), wide = this.size.width >= NARROW;
    const { width: w, height: h } = DIGIT;
    return h_flex().id("lofi-j-clock").size_full().px(PAD_X).items_center().overflow_hidden().bg(t.chrome)
      .when(wide, (el) => el.justify_between()).when(!wide, (el) => el.justify_center())
      .on_size_change((size, cx) => { this.size = size; cx.notify(); })
      .when(wide, (el) => el.child(div().flex_none().text_size(12).text_color(t.muted ?? t.foreground).child(this.now.date)))
      .child(h_flex().flex_none().gap(GAP)
        .children([...this.now.time].map((c) => (c === ":" ? this.colon(STROKE, h, t.accent) : this.digit(Number(c), w, h, t.accent)))));
  }
}
