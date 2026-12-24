import { mkdtempSync, readdirSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parsePackument, trimPackument } from "../src/clients/npm.ts";
import { parseSimple, trimSimple } from "../src/clients/pypi.ts";
import { DiskCache, MemoryCache, requestJson } from "../src/http.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("cache em disco", () => {
  it("apaga o que passou de um dia", () => {
    const dir = mkdtempSync(join(tmpdir(), "vibe-dome-cache-"));
    dirs.push(dir);
    new DiskCache(dir).set("velho", 1, 1000);
    const [old = ""] = readdirSync(dir);
    const before = new Date(Date.now() - 25 * 3_600_000);
    utimesSync(join(dir, old), before, before);
    const cache = new DiskCache(dir);
    cache.set("novo", 2, 1000);
    expect(readdirSync(dir)).toHaveLength(1);
    expect(cache.get("novo")).toBe(2);
  });

  it("npm: a resposta reduzida dá o mesmo resultado que a inteira", () => {
    const body = {
      name: "x",
      readme: "texto longo",
      "dist-tags": { latest: "1.1.0" },
      time: { created: "2020-01-01", "1.0.0": "2020-01-01", "1.1.0": "2020-02-01", "0.9.0": "x" },
      versions: {
        "1.0.0": { scripts: { postinstall: "node a.js" }, dependencies: { a: "1" } },
        "1.1.0": { deprecated: "não use", dist: { tarball: "https://x" } },
        "1.2.0": "inválida",
      },
    };
    expect(parsePackument("x", trimPackument(body))).toEqual(parsePackument("x", body));
    expect(JSON.stringify(trimPackument(body))).not.toMatch(/readme|tarball|dependencies/);
    expect(trimPackument("não é objeto")).toBe("não é objeto");
  });

  it("PyPI: a resposta reduzida dá o mesmo resultado que a inteira", () => {
    const body = {
      files: [
        {
          filename: "x-1.0-py3-none-any.whl",
          url: "https://x",
          hashes: {},
          "upload-time": "2020-01-01T00:00:00Z",
        },
        { filename: "x-1.1.tar.gz", yanked: "quebrado" },
      ],
    };
    expect(parseSimple("x", trimSimple(body))).toEqual(parseSimple("x", body));
    expect(trimSimple({ versions: {} })).toEqual({ versions: {} });
  });
});

describe("requisição", () => {
  const request = { url: "https://x.dev/a", ttlMs: 1000 };
  const attempts = async (statuses: number[]) => {
    let calls = 0;
    const result = requestJson(
      {
        fetch: async () => {
          const status = statuses[calls++] ?? 0;
          if (status === 0) throw new Error("rede");
          return new Response("{}", { status });
        },
        cache: new MemoryCache(),
        timeoutMs: 100,
        retryDelayMs: 0,
      },
      request,
    );
    return { status: await result.then((r) => r.status).catch((e: Error) => e.name), calls };
  };

  it("falha de rede, 429 e 5xx têm uma segunda tentativa; o resto não", async () => {
    expect(await attempts([429, 200])).toEqual({ status: 200, calls: 2 });
    expect(await attempts([0, 200])).toEqual({ status: 200, calls: 2 });
    expect(await attempts([503, 503, 200])).toEqual({ status: "NetworkError", calls: 2 });
    expect(await attempts([404])).toEqual({ status: 404, calls: 1 });
    expect(await attempts([403])).toEqual({ status: "MalformedResponseError", calls: 1 });
  });
});
