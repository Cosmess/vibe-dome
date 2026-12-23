// Grava as fixtures dos casos reais da SPEC consultando só metadados.
//
// Regra 6 da SPEC: nunca baixa tarball nem wheel e nunca instala nada. As únicas
// URLs consultadas são o packument e os downloads do npm, a Simple API e a API JSON
// do PyPI e a API de consulta do OSV. Cada fixture guarda só os campos que as regras
// usam, mais a URL, o status HTTP, a data e o SHA-256 da resposta original.
//
// Uso (exige Node 22.18 ou superior, que executa TypeScript direto):
//   pnpm fixtures:record

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parsePackument } from "../../packages/core/src/clients/npm.ts";
import { parseSimple } from "../../packages/core/src/clients/pypi.ts";
import { DEFAULT_LIMITS } from "../../packages/core/src/limits.ts";
import type { PackageMetadata } from "../../packages/core/src/metadata.ts";
import { resolveVersion } from "../../packages/core/src/resolve.ts";

const FIXTURES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const USER_AGENT = "vibe-dome-fixture-recorder (+https://github.com/Cosmess/vibe-dome)";
const TIMEOUT_MS = 30_000;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

interface Recorded {
  url: string;
  method: "GET" | "POST";
  status: number;
  recordedAt: string;
  sha256: string;
  body: Json;
}

async function request(
  url: string,
  init: { method?: "GET" | "POST"; accept?: string; body?: Json } = {},
): Promise<{ status: number; raw: string }> {
  const headers: Record<string, string> = {
    "user-agent": USER_AGENT,
    accept: init.accept ?? "application/json",
  };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(url, {
    method: init.method ?? "GET",
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  return { status: response.status, raw: await response.text() };
}

function parse(raw: string): Json {
  try {
    return JSON.parse(raw) as Json;
  } catch {
    return null;
  }
}

function isObject(value: Json | undefined): value is { [key: string]: Json } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Packument do npm: tempos de publicação, dist-tags e, por versão, só o que as regras
// usam (depreciação, script de instalação e dependências).
function trimPackument(body: Json): Json {
  if (!isObject(body)) return body;
  const versions: { [key: string]: Json } = {};
  if (isObject(body.versions)) {
    for (const [version, manifest] of Object.entries(body.versions)) {
      if (!isObject(manifest)) continue;
      const entry: { [key: string]: Json } = {};
      if (manifest.deprecated !== undefined) entry.deprecated = manifest.deprecated;
      if (manifest.hasInstallScript !== undefined)
        entry.hasInstallScript = manifest.hasInstallScript;
      if (isObject(manifest.scripts)) {
        // Só os scripts de ciclo de instalação, no mesmo formato do packument.
        const scripts: { [key: string]: Json } = {};
        for (const name of ["preinstall", "install", "postinstall"]) {
          const script = manifest.scripts[name];
          if (script !== undefined) scripts[name] = script;
        }
        if (Object.keys(scripts).length > 0) entry.scripts = scripts;
      }
      if (isObject(manifest.dependencies)) entry.dependencies = manifest.dependencies;
      versions[version] = entry;
    }
  }
  const trimmed: { [key: string]: Json } = {
    name: body.name ?? null,
    "dist-tags": body["dist-tags"] ?? null,
    time: body.time ?? null,
    versions,
  };
  if (body.error !== undefined) trimmed.error = body.error;
  return trimmed;
}

// Simple API do PyPI (PEP 691): por versão, a data de upload mais antiga e se há
// wheel, sdist ou arquivo retirado (yanked).
function trimSimple(body: Json): Json {
  if (!isObject(body) || !Array.isArray(body.files)) return body;
  const versions: { [key: string]: { [key: string]: Json } } = {};
  const versionOf = (filename: string): string | null => {
    const wheel = /^[^-]+-([^-]+)-.*\.whl$/.exec(filename);
    if (wheel?.[1]) return wheel[1];
    const sdist = /^.+-([0-9][^-]*)\.(tar\.gz|zip|tar\.bz2)$/.exec(filename);
    return sdist?.[1] ?? null;
  };
  for (const file of body.files) {
    if (!isObject(file) || typeof file.filename !== "string") continue;
    const version = versionOf(file.filename);
    if (version === null) continue;
    const entry = versions[version] ?? { hasWheel: false, hasSdist: false, yanked: false };
    if (file.filename.endsWith(".whl")) entry.hasWheel = true;
    else entry.hasSdist = true;
    if (file.yanked !== undefined && file.yanked !== false) entry.yanked = true;
    if (typeof file["upload-time"] === "string") {
      const current = entry.firstUpload;
      if (typeof current !== "string" || file["upload-time"] < current)
        entry.firstUpload = file["upload-time"];
    }
    versions[version] = entry;
  }
  return { name: body.name ?? null, versions };
}

// API JSON do PyPI: só os campos de identificação e o resumo, onde aparece o aviso
// de pacote descontinuado.
function trimPypiJson(body: Json): Json {
  if (!isObject(body) || !isObject(body.info)) return body;
  const info = body.info;
  return {
    info: {
      name: info.name ?? null,
      version: info.version ?? null,
      summary: info.summary ?? null,
      yanked: info.yanked ?? null,
      project_urls: info.project_urls ?? null,
    },
  };
}

// OSV: identificadores, aliases, resumo e os dados que distinguem malware
// (prefixo MAL- e CWE-506 em database_specific).
function trimOsv(body: Json): Json {
  if (!isObject(body)) return body;
  const vulns = Array.isArray(body.vulns) ? body.vulns : [];
  return {
    vulns: vulns.filter(isObject).map((vuln) => ({
      id: vuln.id ?? null,
      aliases: vuln.aliases ?? [],
      summary: vuln.summary ?? null,
      published: vuln.published ?? null,
      withdrawn: vuln.withdrawn ?? null,
      database_specific: isObject(vuln.database_specific)
        ? { cwe_ids: vuln.database_specific.cwe_ids ?? null }
        : null,
    })),
  };
}

async function record(
  path: string,
  url: string,
  trim: (body: Json) => Json,
  init: { method?: "GET" | "POST"; accept?: string; body?: Json } = {},
): Promise<void> {
  const { status, raw } = await request(url, init);
  const fixture: Recorded & { requestBody?: Json } = {
    url,
    method: init.method ?? "GET",
    status,
    recordedAt: new Date().toISOString(),
    sha256: createHash("sha256").update(raw).digest("hex"),
    body: trim(parse(raw)),
  };
  if (init.body !== undefined) fixture.requestBody = init.body;
  const file = join(FIXTURES_DIR, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(fixture, null, 2)}\n`);
  console.log(`${status} ${path}`);
}

const keep = (body: Json): Json => body;

function safe(name: string): string {
  return name.replace("/", "__");
}

async function npmPackage(name: string): Promise<void> {
  const dir = `npm/${safe(name)}`;
  await record(
    `${dir}/packument.json`,
    `https://registry.npmjs.org/${name.replace("/", "%2F")}`,
    trimPackument,
  );
  await record(
    `${dir}/downloads-last-week.json`,
    `https://api.npmjs.org/downloads/point/last-week/${name}`,
    keep,
  );
}

async function osv(path: string, ecosystem: string, name: string, version?: string) {
  const body: Json = { package: { name, ecosystem } };
  if (version !== undefined) body.version = version;
  await record(path, "https://api.osv.dev/v1/query", trimOsv, { method: "POST", body });
}

async function pypiPackage(name: string): Promise<void> {
  const dir = `pypi/${name}`;
  await record(`${dir}/simple.json`, `https://pypi.org/simple/${name}/`, trimSimple, {
    accept: "application/vnd.pypi.simple.v1+json",
  });
  await record(`${dir}/project.json`, `https://pypi.org/pypi/${name}/json`, trimPypiJson);
}

async function main(): Promise<void> {
  for (const name of ["axios", "axxios", "axois", "axiosqqq", "preact"]) {
    await npmPackage(name);
  }
  await osv("npm/axios/osv-1.14.1.json", "npm", "axios", "1.14.1");
  for (const name of ["axxios", "axois", "axiosqqq"]) {
    await osv(`npm/${name}/osv.json`, "npm", name);
  }

  // A versão que o motor consulta no OSV é a que ele resolve com o corte de data.
  for (const name of ["axios", "axxios", "preact"]) {
    const version = resolved(
      parsePackument(name, await readBody(`npm/${safe(name)}/packument.json`)),
    );
    await osv(`npm/${name}/osv-resolved.json`, "npm", name, version);
  }

  for (const name of ["cv2", "sklearn", "opencv-python", "scikit-learn", "requests"]) {
    await pypiPackage(name);
  }
  await osv("pypi/sklearn/osv.json", "PyPI", "sklearn");
  const requests = resolved(parseSimple("requests", await readBody("pypi/requests/simple.json")));
  await osv("pypi/requests/osv-resolved.json", "PyPI", "requests", requests);
}

async function readBody(path: string): Promise<Json> {
  const fixture = JSON.parse(await readFile(join(FIXTURES_DIR, path), "utf8")) as Recorded;
  return fixture.body;
}

function resolved(metadata: PackageMetadata): string {
  const version = resolveVersion(metadata, undefined, new Date(), DEFAULT_LIMITS).resolved;
  if (!version) throw new Error(`sem versão resolvida para ${metadata.name}`);
  return version;
}

await main();
