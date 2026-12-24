// `remove`: tira o plugin do Claude Code e apaga ~/.vibe-dome. O vibe-dome não muda
// ~/.npmrc nem pip.conf, então não há mais nada a desfazer.

import { rmSync } from "node:fs";
import { type ClaudeOptions, claude, installedPlugins } from "./claude.ts";
import type { Ask } from "./human.ts";

export interface RemoveOptions extends ClaudeOptions {
  ask: Ask;
  print: (text: string) => void;
  stateDir: string;
}

const UNINSTALL_SCOPES = new Set(["user", "project", "local"]);

/** Devolve true se tudo foi removido. */
export async function remove(options: RemoveOptions): Promise<boolean> {
  const { ask, print, stateDir } = options;
  const plugins = await installedPlugins(options);
  print("Isto remove a proteção do vibe-dome:");
  for (const p of plugins ?? []) print(`- plugin ${p.id} (${p.scope}) do Claude Code`);
  print(`- ${stateDir}, com o cache e as suas exceções`);
  if ((await ask('Digite "remover" para confirmar: ')).toLowerCase() !== "remover") {
    print("Cancelado: nada mudou.");
    return false;
  }

  // O plugin sai primeiro: com ele ativo, a pasta seria criada de novo.
  let complete = plugins !== null;
  if (plugins === null) {
    print("Não consegui falar com o Claude Code. Remova o plugin por lá, em /plugin.");
  }
  for (const { id, scope } of plugins ?? []) {
    const result = UNINSTALL_SCOPES.has(scope)
      ? await claude(["plugin", "uninstall", id, "--scope", scope], options)
      : null;
    if (result?.code === 0) print(`Plugin ${id} removido.`);
    else {
      complete = false;
      print(`Não consegui remover o plugin ${id} (${scope}). Remova em /plugin, no Claude Code.`);
    }
  }
  rmSync(stateDir, { recursive: true, force: true });
  print(`${stateDir} apagada.`);
  print(
    complete
      ? "Pronto. As sessões do Claude abertas agora só mudam depois de reiniciadas."
      : "O plugin ainda está instalado.",
  );
  return complete;
}
