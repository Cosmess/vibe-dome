import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { defaultRunner, errorTail } from "../src/process.ts";

const options = { cwd: tmpdir(), timeoutMs: 10_000 };

describe("defaultRunner", () => {
  it("devolve código, saída e erro sem passar pelo shell", async () => {
    const result = await defaultRunner(
      process.execPath,
      ["-e", "console.log('$HOME && echo x'); console.error('falhou'); process.exit(3)"],
      options,
    );
    expect(result.code).toBe(3);
    expect(result.stdout.trim()).toBe("$HOME && echo x");
    expect(errorTail(result)).toBe("falhou");
  });

  it("prazo estourado devolve código diferente de zero", async () => {
    const result = await defaultRunner(process.execPath, ["-e", "setTimeout(() => {}, 5000)"], {
      ...options,
      timeoutMs: 100,
    });
    expect(result.code).not.toBe(0);
  });
});
