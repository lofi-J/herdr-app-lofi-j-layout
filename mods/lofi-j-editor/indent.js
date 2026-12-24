// Changes how deep each level of a code file is set in: 2 spaces per level to 4,
// and so on. It moves levels, it doesn't repair them, and leaves the text alone
// (with the reason) wherever moving a line could change what the file means.

// Not here: YAML ("- a: 1" and the keys under it line up by column), Markdown and
// plain text (spaces carry meaning).
const CODE = new Set(["js", "ts", "jsx", "tsx", "mjs", "cjs", "mts", "cts", "py", "sql", "css", "scss", "less", "html", "htm", "xml", "svg", "go", "rs", "java", "kt", "c", "h", "php", "rb", "sh", "bash", "zsh", "toml"]);
// A quote that can hold a line break: an odd number on a line may open one.
const QUOTES = { sql: `'"`, php: `'"`, rb: `'"`, sh: `'"`, bash: `'"`, zsh: `'"`, rs: `"` };

function hasLongText(text, lines, ext) {
  if (/"""|'''/.test(text) || /<<[-~<]?\s*["'\\]?[A-Za-z_]/.test(text) || /<(pre|textarea)\b/i.test(text)) return true;
  const quotes = `\`${QUOTES[ext] ?? ""}`;
  return lines.some((l) => /\\\r?$/.test(l) || [...quotes].some((q) => (l.replace(/\\./g, "").split(q).length - 1) % 2 === 1));
}

// { text } with the new indent, { kept: reason }, or null where it doesn't apply.
export function reindent(text, ext, to) {
  if (!CODE.has(ext)) return null;
  const lines = text.split("\n");
  const depth = (l) => /^ */.exec(l)[0].length;
  // " * " inside a block comment sits one past its level.
  const extra = (l) => (/^ *\*/.test(l) && depth(l) % 2 === 1 ? 1 : 0);
  const used = lines.filter((l) => l.trim() && depth(l) - extra(l) > 0);
  if (!used.length) return null;
  const unit = Math.min(...used.map((l) => depth(l) - extra(l)));
  if (unit === to) return null;
  if (lines.some((l) => /^ *\t/.test(l))) return { kept: "it is indented with tabs" };
  if (unit < 2 || used.some((l) => (depth(l) - extra(l)) % unit)) return { kept: "its indents are uneven" };
  if (hasLongText(text, lines, ext)) return { kept: "it may hold text that runs over several lines" };
  return { text: lines.map((l) => {
    if (!l.trim()) return l;
    const n = depth(l), x = extra(l);
    return " ".repeat(((n - x) / unit) * to + x) + l.slice(n);
  }).join("\n") };
}
