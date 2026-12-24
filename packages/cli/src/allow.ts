// `allow`: a pessoa libera um pacote bloqueado, numa versão exata e com motivo (ADR-0021).

import { type Engine, type Finding, type PackageRequest, RELEASABLE } from "@vibe-dome/core";
import { addException, describeFinding } from "@vibe-dome/hooks";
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
    print(`\`${name}\` não está bloqueado: não precisa de exceção.`);
    return true;
  }
  print("O vibe-dome bloqueia este pacote:");
  for (const f of verdict.findings) print(`- ${describeFinding(f, ecosystem)}`);

  const fixed = verdict.findings.filter((f) => !RELEASABLE.has(f.code));
  if (fixed.length > 0 || version === null) {
    print(refusal(fixed));
    return false;
  }

  print(
    `\nA exceção vale só para \`${name}\` na versão ${version}. Confira antes a página do pacote e quem publica.`,
  );
  // biome-ignore lint/suspicious/noControlCharactersInRegex: tira controle do terminal.
  const reason = (await ask("Por que você confia nele? ")).replace(/[\u0000-\u001f\u007f]+/g, " ");
  if (reason.trim() === "") return cancelled(print);
  const typed = await ask("Para confirmar, digite o nome do pacote: ");
  if (typed !== name) return cancelled(print);

  addException(stateDir, {
    ecosystem,
    name,
    version,
    reason: reason.trim().slice(0, 200),
    createdAt: now.toISOString(),
  });
  print(`Liberado: \`${name}\` ${version}. Pode pedir a instalação ao Claude de novo.`);
  return true;
}

function cancelled(print: (text: string) => void): false {
  print("Cancelado: nada mudou.");
  return false;
}

function refusal(findings: readonly Finding[]): string {
  const has = (code: Finding["code"]) => findings.some((f) => f.code === code);
  if (has("KNOWN_MALWARE")) return "Malware conhecido não pode ser liberado.";
  if (has("CANARY")) return "O pacote de teste fica sempre bloqueado.";
  if (has("UNVERIFIABLE"))
    return "Sem conseguir verificar, não dá para liberar. Confira a rede e tente de novo.";
  if (has("FRESH_VERSION"))
    return "Versão recente demais não é liberada: use a anterior ou espere os 3 dias.";
  return "Este tipo de bloqueio não aceita exceção.";
}
