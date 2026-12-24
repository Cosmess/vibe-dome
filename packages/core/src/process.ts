// Execução de gerenciadores de pacote para resolver a árvore.
//
// Os argumentos são só opções fixas e caminhos temporários do vibe-dome: o que vem do
// pedido (nomes e faixas) vai para arquivos (package.json, requirements), nunca para a
// linha de comando. No macOS e no Linux não passa pelo shell. No Windows, `npm` é um
// `.cmd`, que o Node só executa com shell; por isso lá os argumentos são conferidos.

import { execFile } from "node:child_process";

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface RunOptions {
  cwd: string;
  timeoutMs: number;
  env?: NodeJS.ProcessEnv;
}

export type Runner = (command: string, args: string[], options: RunOptions) => Promise<RunResult>;

/** A árvore não pôde ser resolvida; o motor decide UNVERIFIABLE. */
export class ResolutionError extends Error {}

const MAX_BUFFER = 64 * 1024 * 1024;
const SAFE_ARG = /^[\w:=./\\@+-]+$/;

export const defaultRunner: Runner = (command, args, options) =>
  new Promise((resolve, reject) => {
    const shim = process.platform === "win32" && command === "npm";
    if (shim && !args.every((arg) => SAFE_ARG.test(arg))) {
      reject(new ResolutionError("argumento inseguro para o shell do Windows"));
      return;
    }
    execFile(
      shim ? "npm.cmd" : command,
      args,
      {
        cwd: options.cwd,
        timeout: options.timeoutMs,
        maxBuffer: MAX_BUFFER,
        // No Windows, o cmd procuraria `npm.cmd` primeiro na pasta do projeto.
        env: {
          ...(options.env ?? process.env),
          ...(shim ? { NoDefaultCurrentDirectoryInExePath: "1" } : {}),
        },
        shell: shim,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        let code = 0;
        if (error) code = typeof error.code === "number" ? error.code : error.killed ? 124 : 1;
        resolve({ code, stdout: String(stdout), stderr: String(stderr || error?.message || "") });
      },
    );
  });

/** Últimas linhas da saída de erro, para a evidência do UNVERIFIABLE. */
export function errorTail(result: RunResult, lines = 3): string {
  const text = (result.stderr || result.stdout).trim();
  return text.split(/\r?\n/).slice(-lines).join(" | ").slice(0, 300);
}
