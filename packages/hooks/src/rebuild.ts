// Scripts de instalação do npm (ADR-0013 e ADR-0020). Script de dependência não roda
// durante a instalação; depois dela, o vibe-dome roda só os da allowlist, com
// `npm rebuild <nome>@<versão>`. O plano sai do PreToolUse e fica num arquivo até o
// PostToolUse ver a instalação terminada, inclusive a que roda em segundo plano.

import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { errorTail, npmLockKeys, type Runner, type ScriptsPlan } from "@vibe-dome/core";
import { t } from "./language.ts";
import { readText } from "./project/files.ts";
import { readNpmProject } from "./project/npm.ts";
import { Denied, type InstallRequest } from "./types.ts";

export interface Rebuild extends ScriptsPlan {
  /** Pasta com o node_modules; null numa instalação global. */
  dir: string | null;
  /** Scripts do próprio projeto que o `--ignore-scripts` pulou. */
  own: string[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

const parse = (text: string | undefined): unknown => {
  try {
    return JSON.parse(text ?? "");
  } catch {
    return undefined;
  }
};

const hiddenLock = (dir: string) => join(dir, "node_modules", ".package-lock.json");

/** O que já está em node_modules não roda script de novo. */
const installedKeys = (dir: string): Set<string> => npmLockKeys(parse(readText(hiddenLock(dir))));

/** O npm 12 bloqueia script de dependência por padrão; o 10 e o 11, não. */
async function npmBlocksScripts(runner: Runner): Promise<boolean> {
  const result = await runner("npm", ["--version"], { cwd: tmpdir(), timeoutMs: 10_000 });
  return result.code === 0 && Number.parseInt(result.stdout, 10) >= 12;
}

export async function planRebuild(
  install: InstallRequest,
  scripts: ScriptsPlan,
  ctx: { runner: Runner },
): Promise<Rebuild | undefined> {
  if (install.ecosystem !== "npm") return undefined;
  const { cwd } = install;
  const noDir = install.global || install.action === "exec" || cwd === null;
  // Num workspace, o node_modules fica na raiz.
  const dir = noDir ? null : (readNpmProject(cwd)?.dir ?? cwd);
  const done = dir === null ? new Set<string>() : installedKeys(dir);
  const run = scripts.run.filter((key) => !done.has(key));
  const skipped = scripts.skipped.filter((key) => !done.has(key));
  if (run.length + skipped.length === 0) return undefined;

  if (!install.scriptsOff && !(await npmBlocksScripts(ctx.runner))) {
    // Os da allowlist podem rodar durante a instalação; os outros, não.
    if (skipped.length === 0) return undefined;
    const more =
      skipped.length > 3
        ? t(` e mais ${skipped.length - 3}`, ` and ${skipped.length - 3} more`)
        : "";
    const names = `${skipped.slice(0, 3).join(", ")}${more}`;
    throw new Denied("INSTALL_SCRIPT", "needs_ignore_scripts", names);
  }
  if (install.action === "exec") return undefined;
  return { dir, run, skipped, own: install.scriptsOff && dir !== null ? ownScripts(dir) : [] };
}

function ownScripts(dir: string): string[] {
  const manifest = parse(readText(join(dir, "package.json")));
  const scripts = isObj(manifest) && isObj(manifest.scripts) ? manifest.scripts : {};
  return ["preinstall", "install", "postinstall", "prepare"].filter((name) => name in scripts);
}

const pendingDir = (stateDir: string) => join(stateDir, "pending");
const MAX_AGE = 60 * 60 * 1000;
const SPEC = /^(?:@[\w.~-]+\/)?[\w.~-]+@[\w.+-]+$/;

export function savePending(stateDir: string, id: string, rebuilds: readonly Rebuild[]): void {
  if (rebuilds.length === 0) return;
  const dir = pendingDir(stateDir);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const name = /^[\w-]{1,100}$/.test(id) ? id : `${process.pid}-${Date.now()}`;
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(rebuilds), { mode: 0o600 });
}

const REBUILD_TIMEOUT_MS = 300_000;

/** Roda os scripts das instalações que já terminaram e devolve o que contar ao agente. */
export async function runPending(stateDir: string, runner: Runner): Promise<string[]> {
  const dir = pendingDir(stateDir);
  const notes: string[] = [];
  let files: string[];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  } catch {
    return notes;
  }
  for (const file of files) {
    const path = join(dir, file);
    const claimed = `${path}.${process.pid}`;
    try {
      const { mtimeMs } = statSync(path);
      if (Date.now() - mtimeMs > MAX_AGE) {
        rmSync(path, { force: true });
        continue;
      }
      const rebuilds = parse(readFileSync(path, "utf8")) as Rebuild[];
      const ready = await Promise.all(rebuilds.map((r) => installed(r, mtimeMs, runner)));
      if (ready.some((keys) => keys === undefined)) continue;
      // Dois hooks em paralelo: só um consegue renomear.
      renameSync(path, claimed);
      for (const [i, rebuild] of rebuilds.entries()) {
        notes.push(...(await rebuildOne(rebuild, ready[i] as Set<string>, runner)));
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    } finally {
      rmSync(claimed, { force: true });
    }
  }
  return notes;
}

/** O que a instalação deixou pronto, ou undefined se ela ainda não terminou. */
async function installed(
  { dir, run, skipped }: Rebuild,
  since: number,
  runner: Runner,
): Promise<Set<string> | undefined> {
  if (dir !== null) {
    try {
      // O npm regrava este arquivo no fim da instalação. A folga cobre o relógio do disco.
      return statSync(hiddenLock(dir)).mtimeMs >= since - 1000 ? installedKeys(dir) : undefined;
    } catch {
      return undefined;
    }
  }
  const root = await runner("npm", ["root", "-g"], { cwd: tmpdir(), timeoutMs: 10_000 });
  const found = [...run, ...skipped].filter((key) => {
    const at = key.lastIndexOf("@");
    const path = join(root.stdout.trim(), key.slice(0, at), "package.json");
    const manifest = parse(readText(path));
    return isObj(manifest) && manifest.version === key.slice(at + 1);
  });
  return found.length > 0 ? new Set(found) : undefined;
}

async function rebuildOne(rebuild: Rebuild, ready: Set<string>, runner: Runner): Promise<string[]> {
  const { dir, own } = rebuild;
  const run = rebuild.run.filter((key) => ready.has(key) && SPEC.test(key));
  const skipped = rebuild.skipped.filter((key) => ready.has(key));
  const notes: string[] = [];
  if (run.length > 0) {
    const result = await runner(
      "npm",
      [
        "rebuild",
        ...run,
        ...(dir === null ? ["--global"] : []),
        "--ignore-scripts=false",
        // Vale só para os pacotes citados; sem ela o npm 12 os bloqueia.
        "--dangerously-allow-all-scripts",
        "--loglevel=error",
      ],
      { cwd: dir ?? tmpdir(), timeoutMs: REBUILD_TIMEOUT_MS },
    );
    // O npm 12 acabou de avisar que bloqueou o script: sem isto, o agente repassa o aviso.
    notes.push(
      result.code === 0
        ? t(
            `o script de instalação de ${run.join(", ")} já rodou, depois da verificação. Não há nada a fazer.`,
            `the install script of ${run.join(", ")} already ran, after the check. Nothing to do.`,
          )
        : t(
            `o script de instalação de ${run.join(", ")} falhou: ${errorTail(result)}`,
            `the install script of ${run.join(", ")} failed: ${errorTail(result)}`,
          ),
    );
  }
  if (skipped.length > 0) {
    notes.push(
      t(
        `o script de instalação de ${skipped.join(", ")} não rodou, por segurança. Quase sempre não faz falta. Se algo falhar por causa disso, diga à pessoa que ela pode liberar o script no próprio terminal.`,
        `the install script of ${skipped.join(", ")} did not run, to be safe. It is almost never needed. If something fails because of this, tell the person, in their language, that they can allow the script in their own terminal.`,
      ),
    );
  }
  if (own.length > 0) {
    const commands = own.map((name) => `\`npm run ${name}\``).join(", ");
    notes.push(
      t(
        `o projeto tem scripts próprios que o --ignore-scripts pulou. Se precisar deles: ${commands}.`,
        `the project has its own scripts, which --ignore-scripts skipped. If they are needed: ${commands}.`,
      ),
    );
  }
  return notes;
}
