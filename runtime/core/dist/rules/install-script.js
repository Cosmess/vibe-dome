// INSTALL_SCRIPT: o comando religa scripts de instalação, ou o pacote Python só existe
// como código-fonte (instalar exigiria executar o build).
//
// No npm, os scripts ficam desligados nas sessões do Claude; só há risco se o comando
// os religar. A allowlist de quem precisa de script entra com o hook (etapa 2).
import { finding } from "./context.js";
export const installScript = (context) => {
    const { metadata, resolved, request } = context;
    const version = context.requestedExact ?? resolved;
    const info = version ? metadata?.versions.get(version) : undefined;
    if (!info)
        return [];
    if (request.ecosystem === "pypi" && !info.hasWheel) {
        return [finding(context, "INSTALL_SCRIPT", { reason: "sdist-only" }, version)];
    }
    if (request.ecosystem === "npm" && context.scriptsEnabled && info.hasInstallScript) {
        return [finding(context, "INSTALL_SCRIPT", { reason: "scripts-enabled" }, version)];
    }
    return [];
};
//# sourceMappingURL=install-script.js.map