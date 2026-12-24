// Metadados de um pacote, iguais para npm e PyPI, montados pelos clientes a partir das
// respostas dos registries. As regras só leem esta forma.
/** Malware no OSV: ID ou alias com MAL-, ou CWE-506 (SPEC, "Detalhes que evitam erro"). */
export function isMalware(vuln) {
    if (vuln.withdrawn)
        return false;
    return (vuln.id.startsWith("MAL-") ||
        vuln.aliases.some((alias) => alias.startsWith("MAL-")) ||
        vuln.cwes.includes("CWE-506"));
}
//# sourceMappingURL=metadata.js.map