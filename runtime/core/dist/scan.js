// `scan`: o projeto que já existe (ADR-0014). Os pacotes já estão instalados, então
// idade, downloads e imitação não mudam nada; o que importa é malware conhecido nas
// versões instaladas. Vulnerabilidade comum só é informada. Uma consulta em lote ao OSV
// cobre a árvore inteira.
import { isMaliciousVersion } from "./base/local-base.js";
import { mapLimit } from "./clients/osv.js";
import { MalformedResponseError, NetworkError } from "./http.js";
import { isMalware } from "./metadata.js";
const CONCURRENCY = 8;
export async function scan(engine, nodes) {
    const report = {
        findings: [],
        vulnerabilities: [],
        unverified: [],
        checked: nodes.length,
        offline: engine.offline,
    };
    const registry = [];
    /** Condenados inteiros pela base, que não sabe as versões. */
    const whole = new Map();
    for (const node of nodes) {
        if (node.source === "registry")
            registry.push(node);
        else if (node.source !== "file") {
            report.unverified.push({ package: node.name, version: node.version, source: node.source });
        }
        const local = engine.base.malicious(node.ecosystem, node.name);
        if (local && isMaliciousVersion(local, node.version)) {
            const found = malware(node, "ossf/malicious-packages", "base");
            report.findings.push(found);
            if (local.whole && node.source === "registry")
                whole.set(found, node);
        }
    }
    if (engine.offline || registry.length === 0)
        return report;
    let results;
    try {
        results = await engine.osvBatch(registry.map((n) => ({ ecosystem: n.ecosystem, name: n.name, version: n.version })));
    }
    catch (error) {
        if (error instanceof NetworkError || error instanceof MalformedResponseError) {
            report.offline = true;
            return report;
        }
        throw error;
    }
    // Pacote legítimo que já foi sequestrado: se o OSV respondeu e não acusa a versão
    // instalada, ela não é a do ataque (ADR-0022).
    const cleared = new Set();
    await mapLimit([...whole], CONCURRENCY, async ([found, node]) => {
        const vulns = results[registry.indexOf(node)] ?? [];
        if (!vulns.some(isMalware) && (await engine.isEstablished(node)))
            cleared.add(found);
    });
    report.findings = report.findings.filter((f) => !cleared.has(f));
    const flagged = new Set(report.findings.map((f) => `${f.package}@${f.version}`));
    for (const [index, node] of registry.entries()) {
        const vulns = (results[index] ?? []).filter((v) => !v.withdrawn);
        const bad = vulns.filter(isMalware);
        if (bad.length > 0 && !flagged.has(`${node.name}@${node.version}`)) {
            report.findings.push(malware(node, bad.map((v) => v.id).join(","), "osv"));
        }
        const common = vulns.filter((v) => !isMalware(v));
        if (common.length > 0) {
            report.vulnerabilities.push({
                package: node.name,
                version: node.version,
                path: node.path,
                ids: common.map((v) => v.id).sort(),
            });
        }
    }
    return report;
}
function malware(node, ids, source) {
    return {
        code: "KNOWN_MALWARE",
        package: node.name,
        version: node.version,
        path: node.path,
        evidence: { ids, source },
    };
}
//# sourceMappingURL=scan.js.map