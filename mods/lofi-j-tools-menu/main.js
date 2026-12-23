// Lofi-J tools menu: the dropdown of the two ⋯ buttons; stays open while ticking.
//   top right (lofi-j-tabs): props { tools, hiddenKey }. A ticked tool has its
//     button there, an unticked one doesn't.
//   top left (lofi-j-chrome): props { sections: "sidebar" }. A ticked section of
//     that layout column shows, an unticked one is hidden. The sections are read
//     from the layout, so a block added there is listed without a change here.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, props, keys, window, shared, setShared, layout, run } from "herdr";

// "cmd-shift-e" -> "⇧⌘E" (macOS) or "Shift+Super+E"; "" when no key is set.
function shortcut(command) {
  const action = `lofi-j-tabs.${command}`;
  const stroke = keys().find((k) => k.action === action)?.keys.trim();
  if (!stroke) return "";
  const mac = window()?.platform === "macos";
  const names = mac ? { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘" } : { ctrl: "Ctrl", alt: "Alt", shift: "Shift", cmd: "Super" };
  const parts = stroke.split("-"), key = parts.pop() || "-";
  return [...Object.keys(names).filter((m) => parts.includes(m)).map((m) => names[m]), key.toUpperCase()].join(mac ? "" : "+");
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Every block under a column, except the brand bar and the footer: without
// those there would be no way back.
const FIXED = "lofi-j-chrome";
function blocks(node) {
  if (node?.type === "block") return node.content?.mod === FIXED ? [] : [node];
  return (node?.children ?? []).flatMap(blocks);
}

// A block's name: its props.title in the layout, else from its id.
const NAMES = { todo: "TODO" };
const nameOf = (block) => block.content?.props?.title ?? NAMES[block.id]
  ?? block.id.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

function sectionItems(column) {
  return blocks(find(layout(), column)).map((b) => ({
    id: b.id, name: nameOf(b), on: !b.hidden,
    toggle: () => run(b.hidden ? "layout.show" : "layout.hide", { id: b.id }),
  }));
}

function toolItems(tools, hiddenKey) {
  const hidden = (hiddenKey && shared(hiddenKey)) ?? {};
  return tools.map((tool) => ({
    id: tool.id, name: tool.name, icon: tool.icon, hint: shortcut(tool.command), on: !hidden[tool.id],
    toggle: () => {
      const next = { ...shared(hiddenKey) };
      if (next[tool.id]) delete next[tool.id]; else next[tool.id] = true;
      setShared(hiddenKey, next);
    },
  }));
}

export default class ToolsMenu extends View {
  render() {
    const t = theme();
    const { tools = [], hiddenKey, sections } = props() ?? {};
    const items = sections ? sectionItems(sections) : toolItems(tools, hiddenKey);
    return v_flex().w_full().p(5).bg(t.popover).text_size(12.8)
      .child(div().px(9).pt(4).pb(4).text_size(11).text_color(t.dim).child(sections ? "왼쪽에 보일 영역" : "상단에 보일 아이콘"))
      .children(items.map((x) => h_flex().id(`tool-${x.id}`).h(31).px(9).gap(9).rounded(7).items_center().flex_none().cursor_pointer()
        .text_color(x.on ? t.foreground : t.dim).hover((s) => s.bg(t.selected))
        .on_click((_e, cx) => { x.toggle(); cx.notify(); })
        .child(div().size(14).flex_none().when(x.on, (el) => el.child(svg("mods/lofi-j-tools-menu/icons/check.svg").size(14).text_color(t.accent))))
        .when(Boolean(x.icon), (el) => el.child(svg(`mods/lofi-j-tabs/icons/${x.icon}.svg`).size(14).flex_none()))
        .child(div().flex_1().child(x.name))
        .when(Boolean(x.hint), (el) => el.child(div().text_size(11).text_color(t.dim).child(x.hint)))));
  }
}
