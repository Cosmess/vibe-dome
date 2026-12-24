// Entrada do hook: lê o evento pela entrada padrão e imprime a decisão. Chamado pelo
// launcher do plugin, que já conferiu a versão do Node.

import { preToolUse } from "./pre-tool-use.ts";

export async function main(event: string | undefined): Promise<void> {
  if (event !== "pre-tool-use") throw new Error(`evento desconhecido: ${event}`);
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  const output = await preToolUse(Buffer.concat(chunks).toString("utf8"));
  // Espera a escrita terminar antes de sair: conexões abertas não seguram o processo.
  if (output !== "") await new Promise<void>((done) => process.stdout.write(output, () => done()));
  process.exit(0);
}
