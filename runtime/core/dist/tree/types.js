// Nó da árvore resolvida, igual para npm e Python.
export const nodeKey = (node) => `${node.name}@${node.version}`;
/** Nós novos ou com versão alterada em relação à árvore anterior (análise incremental). */
export function newNodes(nodes, previous) {
    return nodes.filter((node) => !previous.has(nodeKey(node)));
}
//# sourceMappingURL=types.js.map