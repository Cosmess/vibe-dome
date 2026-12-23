// Base local: pacotes populares, maliciosos e nomes de import (packages/core/data).
//
// Funciona sem rede. Gerada por scripts/update-base.ts e versionada no repositório.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalName, skeleton, splitScope } from "../names.ts";
import type { Ecosystem } from "../types.ts";
import { versionMatchesToken } from "../versions.ts";

export interface PopularEntry {
  /** Nome como publicado. */
  name: string;
  /** Nome canônico (minúsculas; PEP 503 no PyPI). */
  canonical: string;
  scope: string | null;
  /** Nome sem o escopo, em minúsculas. */
  bare: string;
  skeleton: string;
  /** Downloads no período da fonte (semana no npm, 30 dias no PyPI); null se desconhecido. */
  downloads: number | null;
}

export interface PopularIndex {
  period: "week" | "30d";
  entries: readonly PopularEntry[];
  get(name: string): PopularEntry | undefined;
  /** Escopos npm que têm pelo menos um pacote popular. */
  scopes: ReadonlySet<string>;
}

export interface MaliciousMatch {
  /** true: o pacote inteiro é malicioso; false: só as versões ou faixas listadas. */
  whole: boolean;
  /** Versões exatas (`1.14.1`) ou faixas (`[1.0.0,1.2.11)`). */
  versions: readonly string[];
}

/** Se a versão está coberta pelo registro de malware. Sem versão, só o pacote inteiro. */
export function isMaliciousVersion(match: MaliciousMatch, version: string | undefined): boolean {
  if (match.whole) return true;
  if (version === undefined) return false;
  return match.versions.some((token) => versionMatchesToken(version, token));
}

export interface ImportNameEntry {
  import: string;
  package: string;
  reason: "missing" | "placeholder" | "unrelated";
}

export interface LocalBase {
  popular(ecosystem: Ecosystem): PopularIndex;
  malicious(ecosystem: Ecosystem, name: string): MaliciousMatch | null;
  importName(ecosystem: Ecosystem, name: string): ImportNameEntry | null;
}

interface PopularFile {
  period: "week" | "30d";
  entries: [string, number | null][];
}

export function buildPopularIndex(ecosystem: Ecosystem, file: PopularFile): PopularIndex {
  const entries: PopularEntry[] = file.entries.map(([name, downloads]) => {
    const canonical = canonicalName(ecosystem, name);
    const split = ecosystem === "npm" ? splitScope(canonical) : { scope: null, name: canonical };
    return {
      name,
      canonical,
      scope: split.scope,
      bare: split.name,
      skeleton: skeleton(split.name),
      downloads,
    };
  });
  const byName = new Map(entries.map((e) => [e.canonical, e]));
  const scopes = new Set(entries.flatMap((e) => (e.scope ? [e.scope] : [])));
  return {
    period: file.period,
    entries,
    get: (name) => byName.get(canonicalName(ecosystem, name)),
    scopes,
  };
}

export function parseMalicious(text: string): Map<string, MaliciousMatch> {
  const out = new Map<string, MaliciousMatch>();
  for (const line of text.split("\n")) {
    if (line === "" || line.startsWith("#")) continue;
    const [name, versions] = line.split("\t");
    if (!name) continue;
    out.set(
      name,
      versions
        ? { whole: false, versions: versions.split(",").filter(Boolean) }
        : { whole: true, versions: [] },
    );
  }
  return out;
}

export interface LocalBaseData {
  popular: Record<Ecosystem, PopularFile>;
  malicious: Record<Ecosystem, string>;
  importNames: { pypi: ImportNameEntry[] };
}

export function createLocalBase(data: LocalBaseData): LocalBase {
  const popular = new Map<Ecosystem, PopularIndex>();
  const malicious = new Map<Ecosystem, Map<string, MaliciousMatch>>();
  const imports = new Map(
    data.importNames.pypi.map((e) => [canonicalName("pypi", e.import), e] as const),
  );
  return {
    popular(ecosystem) {
      let index = popular.get(ecosystem);
      if (!index) {
        index = buildPopularIndex(ecosystem, data.popular[ecosystem]);
        popular.set(ecosystem, index);
      }
      return index;
    },
    malicious(ecosystem, name) {
      let map = malicious.get(ecosystem);
      if (!map) {
        map = parseMalicious(data.malicious[ecosystem]);
        malicious.set(ecosystem, map);
      }
      return map.get(canonicalName(ecosystem, name)) ?? null;
    },
    importName(ecosystem, name) {
      if (ecosystem !== "pypi") return null;
      return imports.get(canonicalName("pypi", name)) ?? null;
    },
  };
}

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "data");

let defaultBase: LocalBase | undefined;

/** Base embarcada no pacote, carregada sob demanda e uma vez por processo. */
export function defaultLocalBase(): LocalBase {
  if (defaultBase) return defaultBase;
  const read = (file: string) => readFileSync(join(DATA_DIR, file), "utf8");
  const lazy = <T>(load: () => T) => {
    let value: T | undefined;
    return () => {
      value ??= load();
      return value;
    };
  };
  const popularNpm = lazy(() => JSON.parse(read("popular-npm.json")) as PopularFile);
  const popularPypi = lazy(() => JSON.parse(read("popular-pypi.json")) as PopularFile);
  const maliciousNpm = lazy(() => read("malicious-npm.txt"));
  const maliciousPypi = lazy(() => read("malicious-pypi.txt"));
  const data: LocalBaseData = {
    popular: {
      get npm() {
        return popularNpm();
      },
      get pypi() {
        return popularPypi();
      },
    },
    malicious: {
      get npm() {
        return maliciousNpm();
      },
      get pypi() {
        return maliciousPypi();
      },
    },
    importNames: JSON.parse(read("import-names.json")) as { pypi: ImportNameEntry[] },
  };
  defaultBase = createLocalBase(data);
  return defaultBase;
}
