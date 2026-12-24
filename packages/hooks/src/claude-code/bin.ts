// Entrada dos hooks: lê o evento pela entrada padrão e imprime a resposta. Chamado pelo
// launcher do plugin, que já conferiu a versão do Node.

import { postToolUse } from "./post-tool-use.ts";
import { preToolUse } from "./pre-tool-use.ts";
import { sessionStart } from "./session-start.ts";

const EVENTS: Record<string, (input: string) => Promise<string>> = {
  "pre-tool-use": (input) => preToolUse(input),
  "post-tool-use": (input) => postToolUse(input),
  "session-start": () => sessionStart(),
};

export async function main(event: string | undefined): Promise<void> {
  const handle = EVENTS[event ?? ""];
  if (!handle) throw new Error(`evento desconhecido: ${event}`);
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  const output = await handle(Buffer.concat(chunks).toString("utf8"));
  // Espera a escrita terminar antes de sair: conexões abertas não seguram o processo.
  if (output !== "") await new Promise<void>((done) => process.stdout.write(output, () => done()));
  process.exit(0);
}
