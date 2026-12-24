// Nó da árvore resolvida, igual para npm e Python.

import type { Ecosystem, PackageSource } from "../types.ts";

export interface TreeNode {
  ecosystem: Ecosystem;
  name: string;
  version: string;
  source: PackageSource;
  /** Caminho mais curto a partir da raiz: do pacote pedido até este. */
  path: string[];
  /** npm: o lockfile marca script de instalação. */
  hasInstallScript: boolean;
}

export const nodeKey = (node: Pick<TreeNode, "name" | "version">): string =>
  `${node.name}@${node.version}`;

/** Nós novos ou com versão alterada em relação à árvore anterior (análise incremental). */
export function newNodes(nodes: TreeNode[], previous: ReadonlySet<string>): TreeNode[] {
  return nodes.filter((node) => !previous.has(nodeKey(node)));
}

/** Pedido de pacote para a árvore: nome e faixa, sem o comando. */
export interface TreeSpec {
  name: string;
  range?: string;
  /** Extras do PyPI, que acrescentam dependências. */
  extras?: string[];
}
