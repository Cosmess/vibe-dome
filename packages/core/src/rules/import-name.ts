// IMPORT_NAME: nome de import usado como nome de pacote (PyPI).
//
// `pip install cv2` no lugar de `pip install opencv-python`. O mapa é curado à mão em
// data/import-names.json: só entra o nome de import cujo pacote no PyPI não existe, é
// placeholder ou não tem relação com a biblioteca. Alternativas legítimas ficam fora.

import type { LocalBase } from "../base/local-base.ts";
import { canonicalName } from "../names.ts";
import type { Ecosystem, Finding } from "../types.ts";

export interface ImportNameInput {
  ecosystem: Ecosystem;
  name: string;
  base: LocalBase;
}

export function importName(input: ImportNameInput): Finding[] {
  const entry = input.base.importName(input.ecosystem, input.name);
  if (!entry) return [];
  if (canonicalName(input.ecosystem, entry.package) === canonicalName(input.ecosystem, input.name))
    return [];
  return [
    {
      code: "IMPORT_NAME",
      package: input.name,
      path: [input.name],
      evidence: { target: entry.package, import: entry.import, reason: entry.reason },
    },
  ];
}
