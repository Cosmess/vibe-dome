import { createLocalBase, type ImportNameEntry, type LocalBase } from "../src/base/local-base.ts";

/** Base pequena e previsível para testes unitários das regras. */
export function testBase(
  options: {
    npm?: [string, number | null][];
    pypi?: [string, number | null][];
    maliciousNpm?: string;
    maliciousPypi?: string;
    imports?: ImportNameEntry[];
  } = {},
): LocalBase {
  return createLocalBase({
    popular: {
      npm: { period: "week", entries: options.npm ?? [] },
      pypi: { period: "30d", entries: options.pypi ?? [] },
    },
    malicious: { npm: options.maliciousNpm ?? "", pypi: options.maliciousPypi ?? "" },
    importNames: { pypi: options.imports ?? [] },
  });
}
