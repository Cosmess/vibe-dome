// Normalização e comparação de nomes de pacote, sem dependências.

import type { Ecosystem } from "./types.ts";

/** Nome canônico para comparar: npm em minúsculas; PyPI pela PEP 503. */
export function canonicalName(ecosystem: Ecosystem, name: string): string {
  const lower = name.trim().toLowerCase();
  return ecosystem === "pypi" ? lower.replace(/[-_.]+/g, "-") : lower;
}

export interface SplitName {
  scope: string | null;
  name: string;
}

/** Separa `@escopo/nome` (npm). Sem escopo, `scope` é null. */
export function splitScope(name: string): SplitName {
  const match = /^@([^/]+)\/(.+)$/.exec(name);
  if (match?.[1] && match[2]) return { scope: match[1], name: match[2] };
  return { scope: null, name };
}

// Caracteres que se confundem na leitura. Cada sequência vira o mesmo "esqueleto".
const HOMOGLYPHS: [RegExp, string][] = [
  [/rn/g, "m"],
  [/vv/g, "w"],
  [/0/g, "o"],
  [/[1il|]/g, "l"],
  [/5/g, "s"],
  [/3/g, "e"],
  [/4/g, "a"],
  [/7/g, "t"],
  [/8/g, "b"],
  [/9/g, "g"],
];

/** Esqueleto do nome: sem separadores e com caracteres parecidos unificados. */
export function skeleton(name: string): string {
  let out = name.toLowerCase().replace(/[-_.]/g, "");
  for (const [pattern, replacement] of HOMOGLYPHS) out = out.replace(pattern, replacement);
  return out;
}

/**
 * Distância de edição com transposição de vizinhos (Damerau-Levenshtein restrita).
 * Para cedo e devolve `max + 1` quando a distância passa de `max`.
 */
export function editDistance(a: string, b: string, max: number): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i < rows; i++) {
    let rowMin = Number.POSITIVE_INFINITY;
    for (let j = 1; j < cols; j++) {
      const row = d[i] as number[];
      const prev = d[i - 1] as number[];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(
        (prev[j] as number) + 1,
        (row[j - 1] as number) + 1,
        (prev[j - 1] as number) + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, ((d[i - 2] as number[])[j - 2] as number) + 1);
      }
      row[j] = value;
      rowMin = Math.min(rowMin, value);
    }
    if (rowMin > max) return max + 1;
  }
  const result = (d[rows - 1] as number[])[cols - 1] as number;
  return result > max ? max + 1 : result;
}

/** Prefixos e sufixos que imitações costumam acrescentar ao nome popular. */
export const IMPOSTOR_AFFIXES = {
  prefixes: ["node-", "js-", "py-", "python-", "py", "real-", "official-"],
  suffixes: ["-js", ".js", "js", "-node", "-py", "-python", "-official", "-dev", "-lib", "-pro"],
};

/** Se `candidate` for `target` com um prefixo ou sufixo de imitação, devolve o afixo. */
export function impostorAffix(candidate: string, target: string): string | null {
  for (const prefix of IMPOSTOR_AFFIXES.prefixes) {
    if (candidate === `${prefix}${target}`) return prefix;
  }
  for (const suffix of IMPOSTOR_AFFIXES.suffixes) {
    if (candidate === `${target}${suffix}`) return suffix;
  }
  return null;
}
