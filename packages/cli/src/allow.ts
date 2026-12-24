// `allow`: a pessoa libera um pacote bloqueado, numa versão exata e com motivo (ADR-0021).

import { type Engine, type Finding, type PackageRequest, RELEASABLE } from "@vibe-dome/core";
import { addException, describeFinding, t } from "@vibe-dome/hooks";
import type { Ask } from "./human.ts";

export interface AllowOptions {
  request: PackageRequest;
  /** Sem exceções carregadas. */
  engine: Engine;
  ask: Ask;
  print: (text: string) => void;
  stateDir: string;
  now: Date;
}

/** Devolve true se o pacote pode ser instalado ao final. */
export async function allow(options: AllowOptions): Promise<boolean> {
  const { request, engine, ask, print, stateDir, now } = options;
  const { ecosystem, name } = request;
  const { verdict, version } = await engine.assess(request);
  if (verdict.decision === "allow") {
    print(
      t(
        `\`${name}\` não está bloqueado: não precisa de exceção.`,
        `\`${name}\` is not blocked: no exception is needed.`,
      ),
    );
    return true;
  }
  print(t("O vibe-dome bloqueia este pacote:", "vibe-dome blocks this package:"));
  for (const f of verdict.findings) print(`- ${describeFinding(f, ecosystem)}`);

  const fixed = verdict.findings.filter((f) => !RELEASABLE.has(f.code));
  if (fixed.length > 0 || version === null) {
    print(refusal(fixed));
    return false;
  }

  print(
    t(
      `\nA exceção vale só para \`${name}\` na versão ${version}. Confira antes a página do pacote e quem publica.`,
      `\nThe exception covers only \`${name}\` at version ${version}. First check the package page and who publishes it.`,
    ),
  );
  // biome-ignore lint/suspicious/noControlCharactersInRegex: tira controle do terminal.
  const control = /[\u0000-\u001f\u007f]+/g;
  const question = t("Por que você confia nele? ", "Why do you trust it? ");
  const reason = (await ask(question)).replace(control, " ");
  if (reason.trim() === "") return cancelled(print);
  const typed = await ask(
    t("Para confirmar, digite o nome do pacote: ", "To confirm, type the package name: "),
  );
  if (typed !== name) return cancelled(print);

  addException(stateDir, {
    ecosystem,
    name,
    version,
    reason: reason.trim().slice(0, 200),
    createdAt: now.toISOString(),
  });
  print(
    t(
      `Liberado: \`${name}\` ${version}. Pode pedir a instalação ao Claude de novo.`,
      `Allowed: \`${name}\` ${version}. You can ask Claude to install it again.`,
    ),
  );
  return true;
}

function cancelled(print: (text: string) => void): false {
  print(t("Cancelado: nada mudou.", "Cancelled: nothing changed."));
  return false;
}

function refusal(findings: readonly Finding[]): string {
  const has = (code: Finding["code"]) => findings.some((f) => f.code === code);
  if (has("KNOWN_MALWARE"))
    return t("Malware conhecido não pode ser liberado.", "Known malware cannot be allowed.");
  if (has("CANARY"))
    return t("O pacote de teste fica sempre bloqueado.", "The test package always stays blocked.");
  if (has("UNVERIFIABLE"))
    return t(
      "Sem conseguir verificar, não dá para liberar. Confira a rede e tente de novo.",
      "It cannot be allowed without being checked. Check your connection and try again.",
    );
  if (has("FRESH_VERSION"))
    return t(
      "Versão recente demais não é liberada: use a anterior ou espere os 3 dias.",
      "A version this recent cannot be allowed: use the previous one or wait 3 days.",
    );
  return t("Este tipo de bloqueio não aceita exceção.", "This kind of block has no exceptions.");
}
