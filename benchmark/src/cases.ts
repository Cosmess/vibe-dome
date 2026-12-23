// Formato dos casos de benchmark/cases e o validador usado pelo teste de formato.
//
// Os códigos do core repetem o `ReasonCode` da SPEC ("Contrato do core"). Quando a
// etapa 1 criar os tipos em @vibe-dome/core, esta lista passa a ser importada de lá.
// Os códigos do hook são negações que não passam pelo core.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

export const CORE_REASON_CODES = [
  "NOT_FOUND",
  "KNOWN_MALWARE",
  "LOOKALIKE",
  "IMPORT_NAME",
  "NEW_PACKAGE",
  "FRESH_VERSION",
  "REMOVED_VERSION",
  "INSTALL_SCRIPT",
  "UNTRUSTED_SOURCE",
  "UNVERIFIABLE",
] as const;

export const HOOK_REASON_CODES = ["SELF_PROTECTION", "UNSUPPORTED_MANAGER", "UNPARSEABLE"] as const;

export type CoreReasonCode = (typeof CORE_REASON_CODES)[number];
export type HookReasonCode = (typeof HOOK_REASON_CODES)[number];
export type ReasonCode = CoreReasonCode | HookReasonCode;

// Códigos que exigem sugestão (SPEC, "Regras de decisão").
const NEEDS_SUGGESTION: readonly ReasonCode[] = ["LOOKALIKE", "IMPORT_NAME", "FRESH_VERSION"];

export interface Expectation {
  decision: "allow" | "deny";
  /** Códigos que o Verdict precisa conter. Outros códigos podem aparecer. */
  codes: ReasonCode[];
  suggestion?: { name: string; version?: string };
}

interface BaseCase {
  id: string;
  description: string;
  expected: { online: Expectation; offline: Expectation };
}

export interface PackageRequestCase {
  ecosystem: "npm" | "pypi";
  name: string;
  range?: string;
  source: "registry" | "git" | "url" | "file";
}

export interface RealCase extends BaseCase {
  kind: "package";
  origin: "real";
  request: PackageRequestCase;
  facts: { checkedAt: string; notes: string };
  fixtures: string[];
}

export type SyntheticCase = BaseCase & {
  origin: "synthetic";
  /** Metadados que a fixture sintética precisa ter; montada na etapa 1, com a regra. */
  scenario: string;
} & (
    | { kind: "package"; request: PackageRequestCase }
    | { kind: "command"; command: string; shell: "bash" | "powershell" }
  );

export type BenchmarkCase = RealCase | SyntheticCase;

/** Casos reais que a tabela "Casos de teste" da SPEC exige. */
export const SPEC_TABLE_CASES = [
  "npm-axios-popular",
  "npm-axxios-lookalike",
  "npm-axois-malware",
  "npm-axiosqqq-malware",
  "npm-axios-1.14.1-hijacked",
  "pypi-cv2-import-name",
  "pypi-sklearn-import-name",
  "npm-preact-popular-similar",
] as const;

const ALL_CODES: readonly string[] = [...CORE_REASON_CODES, ...HOOK_REASON_CODES];
const ID_PATTERN = /^[a-z0-9][a-z0-9.-]*$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

function checkExpectation(value: unknown, where: string, errors: string[]): void {
  if (!isObj(value)) {
    errors.push(`${where}: precisa ser um objeto`);
    return;
  }
  const { decision, codes, suggestion } = value;
  if (decision !== "allow" && decision !== "deny") {
    errors.push(`${where}.decision: precisa ser "allow" ou "deny"`);
  }
  if (!Array.isArray(codes)) {
    errors.push(`${where}.codes: precisa ser uma lista`);
    return;
  }
  for (const code of codes) {
    if (typeof code !== "string" || !ALL_CODES.includes(code)) {
      errors.push(`${where}.codes: código desconhecido ${JSON.stringify(code)}`);
    }
  }
  if (decision === "allow" && codes.length > 0) {
    errors.push(`${where}: "allow" não pode ter códigos`);
  }
  if (decision === "deny" && codes.length === 0) {
    errors.push(`${where}: "deny" precisa de pelo menos um código`);
  }
  const needsSuggestion = codes.some((code) => NEEDS_SUGGESTION.includes(code as ReasonCode));
  if (needsSuggestion && !(isObj(suggestion) && isText(suggestion.name))) {
    errors.push(`${where}.suggestion: ${codes.join(", ")} exige sugestão com name`);
  }
  if (suggestion !== undefined && !(isObj(suggestion) && isText(suggestion.name))) {
    errors.push(`${where}.suggestion: precisa ter name`);
  }
}

function checkRequest(value: unknown, errors: string[]): void {
  if (!isObj(value)) {
    errors.push("request: precisa ser um objeto");
    return;
  }
  if (value.ecosystem !== "npm" && value.ecosystem !== "pypi") {
    errors.push('request.ecosystem: precisa ser "npm" ou "pypi"');
  }
  if (!isText(value.name)) errors.push("request.name: obrigatório");
  if (value.range !== undefined && !isText(value.range)) {
    errors.push("request.range: se presente, não pode ser vazio");
  }
  if (!["registry", "git", "url", "file"].includes(value.source as string)) {
    errors.push("request.source: precisa ser registry, git, url ou file");
  }
}

/** Valida um caso e devolve a lista de erros; lista vazia significa caso válido. */
export function validateCase(value: unknown, fileName: string, fixturesDir: string): string[] {
  const errors: string[] = [];
  if (!isObj(value)) return ["o caso precisa ser um objeto JSON"];

  const { id, kind, origin, description, expected } = value;
  if (!isText(id) || !ID_PATTERN.test(id)) errors.push("id: obrigatório, minúsculas e hífens");
  if (isText(id) && basename(fileName, ".json") !== id) {
    errors.push(`id: precisa ser igual ao nome do arquivo (${fileName})`);
  }
  if (!isText(description)) errors.push("description: obrigatório");
  if (kind !== "package" && kind !== "command") errors.push('kind: "package" ou "command"');
  if (origin !== "real" && origin !== "synthetic") errors.push('origin: "real" ou "synthetic"');

  if (!isObj(expected)) {
    errors.push("expected: precisa ter online e offline");
  } else {
    checkExpectation(expected.online, "expected.online", errors);
    checkExpectation(expected.offline, "expected.offline", errors);
  }

  if (kind === "package") checkRequest(value.request, errors);
  if (kind === "command") {
    if (!isText(value.command)) errors.push("command: obrigatório");
    if (value.shell !== "bash" && value.shell !== "powershell") {
      errors.push('shell: "bash" ou "powershell"');
    }
    if (origin === "real") errors.push("casos de comando são sempre sintéticos");
  }

  if (origin === "real") {
    const { facts, fixtures } = value;
    if (!isObj(facts) || !isText(facts.notes) || !DATE_PATTERN.test(String(facts.checkedAt))) {
      errors.push("facts: precisa de checkedAt (AAAA-MM-DD) e notes");
    }
    if (!Array.isArray(fixtures) || fixtures.length === 0) {
      errors.push("fixtures: caso real precisa de pelo menos uma fixture");
    } else {
      for (const fixture of fixtures) {
        if (typeof fixture !== "string" || !existsSync(join(fixturesDir, fixture))) {
          errors.push(`fixtures: arquivo inexistente ${JSON.stringify(fixture)}`);
        }
      }
    }
  }
  if (origin === "synthetic" && !isText(value.scenario)) {
    errors.push("scenario: caso sintético precisa descrever os metadados da fixture");
  }
  return errors;
}

/** Valida uma fixture gravada por scripts/record-fixtures.ts. */
export function validateFixture(value: unknown): string[] {
  const errors: string[] = [];
  if (!isObj(value)) return ["a fixture precisa ser um objeto JSON"];
  if (!isText(value.url) || !String(value.url).startsWith("https://")) {
    errors.push("url: precisa ser https");
  }
  if (value.method !== "GET" && value.method !== "POST") errors.push("method: GET ou POST");
  if (typeof value.status !== "number") errors.push("status: obrigatório");
  if (!isText(value.recordedAt) || Number.isNaN(Date.parse(String(value.recordedAt)))) {
    errors.push("recordedAt: data ISO obrigatória");
  }
  if (!/^[0-9a-f]{64}$/.test(String(value.sha256)))
    errors.push("sha256: hash da resposta original");
  if (!("body" in value)) errors.push("body: obrigatório (pode ser null)");
  return errors;
}

export function loadJsonFiles(dir: string): { file: string; value: unknown }[] {
  const out: { file: string; value: unknown }[] = [];
  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".json")) {
        out.push({ file: path, value: JSON.parse(readFileSync(path, "utf8")) as unknown });
      }
    }
  };
  walk(dir);
  return out.sort((a, b) => a.file.localeCompare(b.file));
}
