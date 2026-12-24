// Comandos que mudam a proteção são da pessoa: exigem terminal interativo e recusam rodar
// dentro de um comando do Claude Code. Dificulta o contorno, não é garantia
// (docs/threat-model.md, A7).

import { createInterface } from "node:readline";
import { t } from "@vibe-dome/hooks";

/** Pergunta à pessoa; undefined quando não há terminal interativo. */
export type Ask = (question: string) => Promise<string>;

export class NotHumanError extends Error {}

export function requireHuman(ask: Ask | undefined, command: string): Ask {
  if (ask) return ask;
  throw new NotHumanError(
    t(
      `\`vibe-dome ${command}\` só roda no terminal, aberto por uma pessoa. O agente não pode usar.`,
      `\`vibe-dome ${command}\` only runs in a terminal opened by a person. The agent cannot use it.`,
    ),
  );
}

/** Ausente sem TTY ou dentro de um comando do Claude Code, que define CLAUDECODE. */
export function terminalAsk(
  stdin: NodeJS.ReadStream,
  stdout: NodeJS.WriteStream,
  claudeCode: string | undefined,
): Ask | undefined {
  if (!stdin.isTTY || !stdout.isTTY || claudeCode) return undefined;
  return (question) =>
    new Promise((resolve) => {
      const lines = createInterface({ input: stdin, output: stdout });
      // Ctrl+C ou Ctrl+D: resposta vazia, que cancela.
      let answer = "";
      lines.once("close", () => resolve(answer));
      lines.question(question, (text) => {
        answer = text.trim();
        lines.close();
      });
    });
}
