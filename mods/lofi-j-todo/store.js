// The todo file: { version, items: [{ id, text, done, created, done_at }] }.
// Every change re-reads the file and is applied to what is there now, so two
// windows (or an editor) never overwrite each other. A file that can't be
// understood is reported, never replaced.

export function parse(text) {
  if (text == null || !text.trim()) return { version: 1, items: [] };
  const doc = JSON.parse(text);
  const ok = doc && Array.isArray(doc.items)
    && doc.items.every((i) => i && typeof i.id === "string" && typeof i.text === "string");
  if (!ok) throw new Error("unexpected format");
  return doc;
}

export const serialize = (doc) => JSON.stringify(doc, null, 2) + "\n";

// Changes: functions from items to items, safe to apply again.
export const add = (item) => (items) => (items.some((i) => i.id === item.id) ? items : [item, ...items]);
export const setDone = (id, done, at) => (items) => items.map((i) => (i.id === id ? { ...i, done, done_at: done ? at : null } : i));
export const setText = (id, text) => (items) => items.map((i) => (i.id === id ? { ...i, text } : i));
export const remove = (ids) => (items) => items.filter((i) => !ids.includes(i.id));

// io: { read(): text | null, write(text, expected) } where write rejects when
// the file is no longer `expected`.
export async function commit(io, change) {
  for (let tries = 0; ; tries++) {
    const before = await io.read();
    const doc = parse(before);
    const items = change(doc.items);
    try {
      await io.write(serialize({ ...doc, items }), before);
      return items;
    } catch (e) {
      // Someone else saved in between: again, on top of theirs.
      if (tries >= 4 || (await io.read()) === before) throw e;
    }
  }
}
