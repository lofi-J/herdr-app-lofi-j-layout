// JSON laid out again: only the space between tokens changes, so long numbers,
// 1.0, escapes and repeated keys stay as written. Throws when it isn't JSON.
export function prettyJson(text, indent = 2) {
  const bom = text.startsWith("\uFEFF") ? "\uFEFF" : "";
  const src = text.slice(bom.length);
  JSON.parse(src);
  const tokens = src.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g) ?? [];
  const eol = src.includes("\r\n") ? "\r\n" : "\n";
  const out = [];
  let depth = 0;
  const line = () => out.push(eol, " ".repeat(depth * indent));
  for (let i = 0; i < tokens.length; i++) {
    const k = tokens[i];
    if (k === "{" || k === "[") {
      if (tokens[i + 1] === (k === "{" ? "}" : "]")) { out.push(k, tokens[++i]); continue; }
      out.push(k); depth++; line();
    } else if (k === "}" || k === "]") { depth--; line(); out.push(k); }
    else if (k === ",") { out.push(k); line(); }
    else if (k === ":") out.push(": ");
    else out.push(k);
  }
  return bom + out.join("") + (/\n\s*$/.test(src) ? eol : "");
}

// The indent a text already uses: its first line set in by 2, 4 or 6 spaces.
export function indentOf(text) {
  const m = /^( {2}| {4}| {6})\S/m.exec(text);
  return m ? m[1].length : null;
}
