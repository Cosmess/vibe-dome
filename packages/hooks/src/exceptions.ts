// Exceções abertas pela pessoa com `vibe-dome allow` (ADR-0021). Cada uma vale para um
// pacote numa versão exata. Arquivo ilegível ou entrada estranha não libera nada.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { canonicalName, type Ecosystem, type Exceptions } from "@vibe-dome/core";

export interface Exception {
  ecosystem: Ecosystem;
  name: string;
  version: string;
  reason: string;
  createdAt: string;
}

const fileIn = (stateDir: string) => join(stateDir, "exceptions.json");

function isException(value: unknown): value is Exception {
  if (typeof value !== "object" || value === null) return false;
  const e = value as Record<string, unknown>;
  return (
    (e.ecosystem === "npm" || e.ecosystem === "pypi") &&
    [e.name, e.version, e.reason, e.createdAt].every((v) => typeof v === "string" && v !== "")
  );
}

export function readExceptions(stateDir: string): Exception[] {
  try {
    const data: unknown = JSON.parse(readFileSync(fileIn(stateDir), "utf8"));
    return Array.isArray(data) ? data.filter(isException) : [];
  } catch {
    return [];
  }
}

export function exceptionsFrom(stateDir: string): Exceptions {
  const all = readExceptions(stateDir);
  return (ecosystem, name) =>
    all
      .filter((e) => e.ecosystem === ecosystem && canonicalName(ecosystem, e.name) === name)
      .map((e) => e.version);
}

/** Grava a exceção; a do mesmo pacote e versão é substituída. */
export function addException(stateDir: string, added: Exception): void {
  const key = (e: Exception) => `${e.ecosystem} ${canonicalName(e.ecosystem, e.name)} ${e.version}`;
  const kept = readExceptions(stateDir).filter((e) => key(e) !== key(added));
  mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  // Troca de uma vez: o hook nunca lê o arquivo pela metade.
  const temporary = `${fileIn(stateDir)}.${process.pid}`;
  writeFileSync(temporary, `${JSON.stringify([...kept, added], null, 2)}\n`, { mode: 0o600 });
  renameSync(temporary, fileIn(stateDir));
}
