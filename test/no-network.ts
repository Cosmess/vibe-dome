// Carregado antes de todo teste (vitest.config.ts): a suíte nunca acessa a rede.
// Testes usam as fixtures gravadas em benchmark/fixtures (ADR-0009).

import net from "node:net";

const blocked = (what: string) => () => {
  throw new Error(`Rede bloqueada nos testes: ${what}. Use as fixtures gravadas.`);
};

globalThis.fetch = blocked("fetch") as typeof fetch;
net.Socket.prototype.connect = blocked("net.Socket.connect") as typeof net.Socket.prototype.connect;
