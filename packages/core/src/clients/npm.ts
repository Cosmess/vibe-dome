// Cliente do registry do npm: packument e downloads da última semana. Só metadados.

import { type HttpOptions, MalformedResponseError, requestJson } from "../http.ts";
import type { PackageMetadata, VersionInfo } from "../metadata.ts";
import { compareVersions } from "../versions.ts";

const REGISTRY = "https://registry.npmjs.org";
const DOWNLOADS = "https://api.npmjs.org/downloads/point/last-week";
const HOUR = 3_600_000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

function date(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Do packument, só o que `parsePackument` lê. */
export function trimPackument(body: unknown): unknown {
  if (!isObj(body) || !isObj(body.versions)) return body;
  const versions: Obj = {};
  for (const [version, manifest] of Object.entries(body.versions)) {
    versions[version] = isObj(manifest)
      ? {
          ...(manifest.deprecated ? { deprecated: String(manifest.deprecated).slice(0, 200) } : {}),
          ...(installScript(manifest) ? { hasInstallScript: true } : {}),
        }
      : manifest;
  }
  return { "dist-tags": body["dist-tags"], time: body.time, versions };
}

function installScript(manifest: Obj): boolean {
  const scripts = isObj(manifest.scripts) ? manifest.scripts : {};
  return (
    manifest.hasInstallScript === true ||
    ["preinstall", "install", "postinstall"].some((s) => scripts[s] !== undefined)
  );
}

export function parsePackument(name: string, body: unknown): PackageMetadata {
  if (!isObj(body)) throw new MalformedResponseError(`packument de ${name} não é um objeto`);
  if (body.versions !== undefined && !isObj(body.versions)) {
    throw new MalformedResponseError(`packument de ${name}: versions inválido`);
  }
  const time = isObj(body.time) ? body.time : {};
  const versions = new Map<string, VersionInfo>();
  for (const [version, manifest] of Object.entries(isObj(body.versions) ? body.versions : {})) {
    if (!isObj(manifest)) continue;
    versions.set(version, {
      publishedAt: date(time[version]),
      deprecated: typeof manifest.deprecated === "string" && manifest.deprecated !== "",
      yanked: false,
      hasInstallScript: installScript(manifest),
      hasWheel: false,
    });
  }
  const removed = new Set<string>();
  for (const key of Object.keys(time)) {
    if (key === "created" || key === "modified" || key === "unpublished") continue;
    if (!versions.has(key)) removed.add(key);
  }
  const distTags = isObj(body["dist-tags"]) ? body["dist-tags"] : {};
  const latest = typeof distTags.latest === "string" ? distTags.latest : null;
  return {
    ecosystem: "npm",
    name,
    exists: versions.size > 0,
    createdAt: date(time.created),
    versions,
    removedVersions: removed,
    latest:
      latest ?? ([...versions.keys()].sort(compareVersions).at(-1) as string | undefined) ?? null,
    unpublished: time.unpublished !== undefined,
  };
}

export class NpmClient {
  private readonly http: HttpOptions;

  constructor(http: HttpOptions) {
    this.http = http;
  }

  async metadata(name: string): Promise<PackageMetadata | null> {
    const url = `${REGISTRY}/${name.replace("/", "%2F")}`;
    const response = await requestJson(this.http, { url, ttlMs: HOUR, trim: trimPackument });
    if (response.status === 404) return null;
    return parsePackument(name, response.body);
  }

  async weeklyDownloads(name: string): Promise<number | null> {
    const response = await requestJson(this.http, {
      url: `${DOWNLOADS}/${name}`,
      ttlMs: 24 * HOUR,
    });
    if (response.status === 404) return 0;
    const body = response.body;
    if (!isObj(body) || typeof body.downloads !== "number") {
      throw new MalformedResponseError(`downloads de ${name} inválidos`);
    }
    return body.downloads;
  }
}
