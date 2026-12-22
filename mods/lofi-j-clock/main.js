// Lofi-J clock: the date (MM.DD (曜日)) and a 24-hour clock (HH:MM:SS) at the top of the sidebar.
import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, settings } from "herdr";

// The clock's own face: a sharp, high-contrast serif.
const CLOCK_FONT = "Baskerville";
const DAYS = ["日", "月", "火", "水", "木", "金", "土"];
const two = (n) => String(n).padStart(2, "0");
const now = () => {
  const d = new Date();
  return {
    date: `${two(d.getMonth() + 1)}.${two(d.getDate())} (${DAYS[d.getDay()]})`,
    time: `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`,
  };
};

export default class Clock extends View {
  init(_props, cx) {
    this.time = now();
    // Redraws every second (the seconds change each tick).
    cx.timer.every(1000, (cx) => {
      const t = now();
      if (t.time !== this.time.time || t.date !== this.time.date) { this.time = t; cx.notify(); }
    });
  }

  render() {
    const t = theme();
    const font = CLOCK_FONT;
    return h_flex().size_full().items_center().justify_center().gap(10).bg(t.chrome)
      .child(div().font_family(font).text_size(16).text_color(t.muted ?? t.foreground).child(this.time.date))
      .child(div().font_family(font).font_semibold().text_size(22).text_color(t.foreground).child(this.time.time));
  }
}
