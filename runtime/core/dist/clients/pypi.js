// Cliente do PyPI: Simple API em JSON (PEP 691) para versões, datas e wheels, e a API
// JSON do projeto para o resumo. Só metadados.
import { MalformedResponseError, requestJson } from "../http.js";
import { canonicalName } from "../names.js";
import { compareVersions } from "../versions.js";
const HOUR = 3_600_000;
const SIMPLE_JSON = "application/vnd.pypi.simple.v1+json";
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
function versionOf(filename) {
    const wheel = /^[^-]+-([^-]+)-.*\.whl$/.exec(filename);
    if (wheel?.[1])
        return wheel[1];
    const sdist = /^.+-([0-9][^-]*)\.(tar\.gz|zip|tar\.bz2)$/.exec(filename);
    return sdist?.[1] ?? null;
}
/**
 * Aceita a resposta da Simple API (com `files`) e a forma reduzida das fixtures
 * (`versions` com `firstUpload`, `hasWheel`, `yanked`).
 */
export function parseSimple(name, body, summary) {
    if (!isObj(body))
        throw new MalformedResponseError(`Simple API de ${name} não é um objeto`);
    const drafts = new Map();
    if (Array.isArray(body.files)) {
        for (const file of body.files) {
            if (!isObj(file) || typeof file.filename !== "string")
                continue;
            const version = versionOf(file.filename);
            if (!version)
                continue;
            const uploaded = typeof file["upload-time"] === "string" ? new Date(file["upload-time"]) : null;
            const yanked = file.yanked !== undefined && file.yanked !== false;
            const draft = drafts.get(version) ?? { publishedAt: null, hasWheel: false, yanked: true };
            if (file.filename.endsWith(".whl") && !yanked)
                draft.hasWheel = true;
            if (!yanked)
                draft.yanked = false;
            if (uploaded && !Number.isNaN(uploaded.getTime())) {
                if (!draft.publishedAt || uploaded < draft.publishedAt)
                    draft.publishedAt = uploaded;
            }
            drafts.set(version, draft);
        }
    }
    else if (isObj(body.versions)) {
        for (const [version, entry] of Object.entries(body.versions)) {
            if (!isObj(entry))
                continue;
            const uploaded = typeof entry.firstUpload === "string" ? new Date(entry.firstUpload) : null;
            drafts.set(version, {
                publishedAt: uploaded && !Number.isNaN(uploaded.getTime()) ? uploaded : null,
                hasWheel: entry.hasWheel === true,
                yanked: entry.yanked === true,
            });
        }
    }
    else {
        throw new MalformedResponseError(`Simple API de ${name}: sem files nem versions`);
    }
    const versions = new Map();
    let createdAt = null;
    for (const [version, draft] of drafts) {
        versions.set(version, {
            publishedAt: draft.publishedAt,
            deprecated: false,
            yanked: draft.yanked,
            hasInstallScript: false,
            hasWheel: draft.hasWheel,
        });
        if (draft.publishedAt && (!createdAt || draft.publishedAt < createdAt)) {
            createdAt = draft.publishedAt;
        }
    }
    const stable = [...versions.entries()]
        .filter(([v, info]) => !info.yanked && !/[a-z]/i.test(v))
        .map(([v]) => v)
        .sort(compareVersions);
    return {
        ecosystem: "pypi",
        name,
        exists: [...versions.values()].some((v) => !v.yanked),
        createdAt,
        versions,
        removedVersions: new Set(),
        latest: stable.at(-1) ?? null,
        unpublished: false,
        ...(summary !== undefined ? { summary } : {}),
    };
}
/** Da Simple API, só o que `parseSimple` lê (sem URLs nem hashes). */
export function trimSimple(body) {
    if (!isObj(body) || !Array.isArray(body.files))
        return body;
    const files = body.files.map((file) => isObj(file)
        ? { filename: file.filename, "upload-time": file["upload-time"], yanked: file.yanked }
        : file);
    return { files };
}
const trimProject = (body) => isObj(body) && isObj(body.info) ? { info: { summary: body.info.summary } } : body;
export class PypiClient {
    http;
    constructor(http) {
        this.http = http;
    }
    async metadata(name) {
        const canonical = canonicalName("pypi", name);
        const simple = await requestJson(this.http, {
            url: `https://pypi.org/simple/${canonical}/`,
            accept: SIMPLE_JSON,
            ttlMs: HOUR,
            trim: trimSimple,
        });
        if (simple.status === 404)
            return null;
        const project = await requestJson(this.http, {
            url: `https://pypi.org/pypi/${canonical}/json`,
            ttlMs: HOUR,
            trim: trimProject,
        });
        let summary;
        if (project.status === 200) {
            const info = isObj(project.body) && isObj(project.body.info) ? project.body.info : null;
            if (!info)
                throw new MalformedResponseError(`API JSON de ${name} sem info`);
            if (typeof info.summary === "string")
                summary = info.summary;
        }
        return parseSimple(canonical, simple.body, summary);
    }
}
//# sourceMappingURL=pypi.js.map