// A Claude Code sub-agent's log as rows to read. No Herdr imports, so node can run it.

const LAST = 120; // rows shown
const clip = (text, lines, chars) => {
  const all = String(text).trim().split("\n");
  const out = all.slice(0, lines).join("\n").slice(0, chars);
  return out.length < all.join("\n").length ? `${out} …` : out;
};
const textOf = (content) => (typeof content === "string" ? content
  : (content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("\n"));
// The input that says what a tool call is about.
const about = (input) => input?.description ?? input?.file_path ?? input?.command ?? input?.pattern ?? input?.query
  ?? input?.url ?? input?.message ?? Object.values(input ?? {}).find((v) => typeof v === "string") ?? "";

const entries = (text) => String(text || "").split("\n").flatMap((line) => {
  try { const d = JSON.parse(line); return d?.message ? [d.message] : []; } catch { return []; } // a cut or half-written line
});

// head: the log's first line (the task given). tail: its last part.
// Rows are { kind: "task" | "say" | "tool" | "result" | "error", text }.
export function rows(head, tail) {
  const out = [];
  for (const m of entries(tail)) {
    if (m.role === "user" && typeof m.content === "string") continue;
    for (const b of Array.isArray(m.content) ? m.content : []) {
      if (m.role === "assistant" && b.type === "text" && b.text.trim()) out.push({ kind: "say", text: clip(b.text, 40, 3000) });
      else if (b.type === "tool_use") out.push({ kind: "tool", text: `${b.name}  ${clip(String(about(b.input)).replace(/^cd [^;&\n]+(;|&&|\n)\s*/, ""), 2, 200)}` });
      else if (b.type === "tool_result") {
        const text = textOf(b.content).trim();
        if (text) out.push({ kind: b.is_error ? "error" : "result", text: clip(text, 4, 320) });
      }
    }
  }
  const first = entries(head)[0];
  const task = first && textOf(first.content);
  return [...(task ? [{ kind: "task", text: clip(task, 12, 900) }] : []), ...out.slice(-LAST)];
}
