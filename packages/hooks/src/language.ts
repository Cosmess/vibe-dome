// Idioma dos textos: português ou inglês (ADR-0024). Os dois ficam lado a lado no código,
// em `t(pt, en)`, para que um não mude sem o outro. O idioma é escolhido uma vez, na
// entrada do processo.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readText } from "./project/files.ts";

export type Language = "pt" | "en";

let current: Language = "pt";

export function setLanguage(language: Language): void {
  current = language;
}

export const t = <T>(pt: T, en: T): T => (current === "pt" ? pt : en);

/** Data e hora no formato do idioma. */
export const formatDate = (date: Date): string => date.toLocaleString(t("pt-BR", "en-US"));

export interface LanguageOptions {
  env: NodeJS.ProcessEnv;
  home: string;
  /** Idioma do sistema operacional; trocável nos testes. */
  system?: () => string | undefined;
}

const of = (name: string): Language => (/^\s*(?:pt|portugu)/i.test(name) ? "pt" : "en");

/** O `language` do Claude Code, as variáveis de idioma e o sistema, nesta ordem. */
export function detectLanguage(options: LanguageOptions): Language {
  const { env, home, system = systemLanguage } = options;
  const settings = join(env.CLAUDE_CONFIG_DIR ?? join(home, ".claude"), "settings.json");
  try {
    const { language } = JSON.parse(readText(settings) ?? "{}") as { language?: unknown };
    if (typeof language === "string" && language.trim() !== "") return of(language);
  } catch {
    // Configuração ilegível: segue para as outras fontes.
  }
  // `C` e `POSIX` não dizem o idioma de ninguém.
  const variable = [env.LC_ALL, env.LC_MESSAGES, env.LANG].find(
    (value) => value && !/^(?:C|POSIX)(?:\.|$)/i.test(value),
  );
  return of(variable ?? system() ?? "en");
}

function systemLanguage(): string | undefined {
  if (process.platform !== "darwin") return Intl.DateTimeFormat().resolvedOptions().locale;
  try {
    // No macOS, o Node não conhece o idioma escolhido nos Ajustes.
    const list = execFileSync("/usr/bin/defaults", ["read", "-g", "AppleLanguages"], {
      encoding: "utf8",
      timeout: 2_000,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return /[a-z]{2,3}(?:-\w+)*/i.exec(list)?.[0];
  } catch {
    return undefined;
  }
}

const fileIn = (stateDir: string) => join(stateDir, "language");

/** Idioma gravado no começo da sessão: os outros hooks não repetem a detecção. */
export function savedLanguage(stateDir: string): Language | undefined {
  const text = readText(fileIn(stateDir))?.trim();
  return text === "pt" || text === "en" ? text : undefined;
}

export function saveLanguage(stateDir: string, language: Language): void {
  try {
    mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    writeFileSync(fileIn(stateDir), language, { mode: 0o600 });
  } catch {
    // Sem o arquivo, cada hook detecta de novo.
  }
}
