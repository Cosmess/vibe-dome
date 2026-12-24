// `remove`: tira o plugin do Claude Code e apaga ~/.vibe-dome. O vibe-dome não muda
// ~/.npmrc nem pip.conf, então não há mais nada a desfazer.

import { rmSync } from "node:fs";
import { t } from "@vibe-dome/hooks";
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
  print(t("Isto remove a proteção do vibe-dome:", "This removes vibe-dome's protection:"));
  for (const p of plugins ?? []) {
    print(
      t(
        `- plugin ${p.id} (${p.scope}) do Claude Code`,
        `- Claude Code plugin ${p.id} (${p.scope})`,
      ),
    );
  }
  print(
    t(
      `- ${stateDir}, com o cache e as suas exceções`,
      `- ${stateDir}, with the cache and your exceptions`,
    ),
  );
  const word = t("remover", "remove");
  const question = t(`Digite "${word}" para confirmar: `, `Type "${word}" to confirm: `);
  if ((await ask(question)).toLowerCase() !== word) {
    print(t("Cancelado: nada mudou.", "Cancelled: nothing changed."));
    return false;
  }

  // O plugin sai primeiro: com ele ativo, a pasta seria criada de novo.
  let complete = plugins !== null;
  if (plugins === null) {
    print(
      t(
        "Não consegui falar com o Claude Code. Remova o plugin por lá, em /plugin.",
        "Claude Code did not answer. Remove the plugin there, in /plugin.",
      ),
    );
  }
  for (const { id, scope } of plugins ?? []) {
    const result = UNINSTALL_SCOPES.has(scope)
      ? await claude(["plugin", "uninstall", id, "--scope", scope], options)
      : null;
    if (result?.code === 0) print(t(`Plugin ${id} removido.`, `Plugin ${id} removed.`));
    else {
      complete = false;
      print(
        t(
          `Não consegui remover o plugin ${id} (${scope}). Remova em /plugin, no Claude Code.`,
          `Could not remove the plugin ${id} (${scope}). Remove it in /plugin, in Claude Code.`,
        ),
      );
    }
  }
  rmSync(stateDir, { recursive: true, force: true });
  print(t(`${stateDir} apagada.`, `${stateDir} deleted.`));
  print(
    complete
      ? t(
          "Pronto. As sessões do Claude abertas agora só mudam depois de reiniciadas.",
          "Done. Claude sessions that are open now only change after a restart.",
        )
      : t("O plugin ainda está instalado.", "The plugin is still installed."),
  );
  return complete;
}
