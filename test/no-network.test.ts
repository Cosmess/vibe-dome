import { describe, expect, it } from "vitest";

describe("isolamento de rede", () => {
  it("fetch falha nos testes", () => {
    expect(() => fetch("https://registry.npmjs.org/axios")).toThrow(/Rede bloqueada/);
  });
});
