// Leitor de TOML do tamanho que pyproject.toml, uv.toml e scripts PEP 723 pedem:
// tabelas, vetores de tabelas, textos, vetores e tabelas em linha. Números, datas e
// booleanos viram texto. O que não entende é erro, e quem chama nega.

export class TomlError extends Error {}

export type TomlValue = string | TomlValue[] | TomlTable;
export interface TomlTable {
  [key: string]: TomlValue;
}

export const isTable = (v: TomlValue | undefined): v is TomlTable =>
  typeof v === "object" && !Array.isArray(v);

/** Lê um caminho de tabelas: `get(doc, "tool", "uv")`. */
export function get(table: TomlTable, ...path: string[]): TomlValue | undefined {
  let value: TomlValue | undefined = table;
  for (const key of path) {
    if (!isTable(value) || !Object.hasOwn(value, key)) return undefined;
    value = value[key];
  }
  return value;
}

export const strings = (value: TomlValue | undefined): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];

const newTable = (): TomlTable => Object.create(null) as TomlTable;

export function parseToml(source: string): TomlTable {
  const src = source.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const root = newTable();
  let current = root;
  let pos = 0;

  const fail = (what: string): never => {
    throw new TomlError(`line ${src.slice(0, pos).split("\n").length}: ${what}`);
  };
  const skip = (newlines: boolean): void => {
    for (;;) {
      const c = src[pos];
      if (c === " " || c === "\t" || (newlines && c === "\n")) pos++;
      else if (c === "#") while (pos < src.length && src[pos] !== "\n") pos++;
      else return;
    }
  };
  const text = (): string => {
    const quote = src[pos] as string;
    const triple = quote.repeat(3);
    const multi = src.startsWith(triple, pos);
    const close = multi ? triple : quote;
    pos += close.length;
    if (multi && src[pos] === "\n") pos++;
    let out = "";
    while (!src.startsWith(close, pos)) {
      if (pos >= src.length || (!multi && src[pos] === "\n")) fail("unterminated string");
      if (quote === '"' && src[pos] === "\\") {
        const unicode = /^\\(?:u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8}))/.exec(src.slice(pos, pos + 10));
        if (unicode) {
          const code = Number.parseInt((unicode[1] ?? unicode[2]) as string, 16);
          if (code > 0x10ffff) fail("invalid escape");
          out += String.fromCodePoint(code);
          pos += unicode[0].length;
          continue;
        }
        const next = src[pos + 1] ?? "";
        const fold = /^\\[ \t]*\n\s*/.exec(src.slice(pos));
        if (multi && fold) {
          pos += fold[0].length;
          continue;
        }
        const plain = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", e: "\x1b" }[next];
        if (plain === undefined && !/["\\]/.test(next)) fail("invalid escape");
        out += plain ?? next;
        pos += 2;
      } else out += src[pos++];
    }
    pos += close.length;
    return out;
  };
  const key = (): string[] => {
    const path: string[] = [];
    for (;;) {
      skip(false);
      if (src[pos] === '"' || src[pos] === "'") path.push(text());
      else {
        const bare = /^[\w-]+/.exec(src.slice(pos, pos + 200))?.[0];
        if (!bare) return fail("invalid key");
        path.push(bare);
        pos += bare.length;
      }
      skip(false);
      if (src[pos] !== ".") return path;
      pos++;
    }
  };
  const descend = (from: TomlTable, path: string[]): TomlTable => {
    let table = from;
    for (const part of path) {
      table[part] ??= newTable();
      let next = table[part] as TomlValue;
      if (Array.isArray(next)) next = next.at(-1) as TomlValue;
      if (!isTable(next)) return fail(`${part} is not a table`);
      table = next;
    }
    return table;
  };
  const assign = (table: TomlTable): void => {
    const path = key();
    if (src[pos] !== "=") fail("missing `=`");
    pos++;
    skip(false);
    const last = path.pop() as string;
    const target = descend(table, path);
    if (Object.hasOwn(target, last)) fail(`${last} repeated`);
    target[last] = value();
  };
  const value = (): TomlValue => {
    const c = src[pos];
    if (c === '"' || c === "'") return text();
    if (c === "[") {
      pos++;
      const items: TomlValue[] = [];
      for (;;) {
        skip(true);
        if (src[pos] === "]") break;
        items.push(value());
        skip(true);
        if (src[pos] === ",") pos++;
        else if (src[pos] !== "]") fail("unterminated array");
      }
      pos++;
      return items;
    }
    if (c === "{") {
      pos++;
      const table = newTable();
      for (;;) {
        skip(true);
        if (src[pos] === "}") break;
        assign(table);
        skip(true);
        if (src[pos] === ",") pos++;
        else if (src[pos] !== "}") fail("unterminated inline table");
      }
      pos++;
      return table;
    }
    const scalar = /^[\w+.:-]+(?: \d[\w.:+-]*)?/.exec(src.slice(pos, pos + 100))?.[0];
    if (!scalar) return fail("invalid value");
    pos += scalar.length;
    return scalar;
  };

  for (;;) {
    skip(true);
    if (pos >= src.length) return root;
    if (src.startsWith("[[", pos)) {
      pos += 2;
      const path = key();
      const last = path.pop() as string;
      const parent = descend(root, path);
      parent[last] ??= [];
      const list = parent[last];
      if (!Array.isArray(list)) return fail(`${last} is not an array`);
      current = newTable();
      list.push(current);
      if (!src.startsWith("]]", pos)) fail("missing `]]`");
      pos += 2;
    } else if (src[pos] === "[") {
      pos++;
      current = descend(root, key());
      if (src[pos] !== "]") fail("missing `]`");
      pos++;
    } else assign(current);
    skip(false);
    if (pos < src.length && src[pos] !== "\n") fail("unexpected text at end of line");
  }
}
