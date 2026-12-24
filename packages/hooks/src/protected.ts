// Configuração que o agente não muda: registry, índices e as proteções da sessão
// (SPEC, "Autoproteção"). Vale para variável de ambiente, flag e `config set`.

import type { DenialReason } from "./types.ts";

type Protection = Extract<DenialReason, "registry" | "protection">;

const NPM_REGISTRY_KEYS =
  /^(?:registry|reg|@[^:]+:registry|replace-registry-host|userconfig|globalconfig|proxy|https-proxy|cafile|ca|strict-ssl)$/;
const NPM_PROTECTION_KEYS =
  /^(?:ignore-scripts|allow-scripts|dangerously-allow-all-scripts|before|enjoy-by|min-release-age|min-release-age-exclude|script-shell|node-gyp)$/;

/** Chave de configuração do npm: registry, proteção ou nenhuma das duas. */
export function npmKey(name: string): Protection | undefined {
  const key = name.toLowerCase().replace(/_/g, "-");
  if (NPM_REGISTRY_KEYS.test(key)) return "registry";
  if (NPM_PROTECTION_KEYS.test(key)) return "protection";
  return undefined;
}

const PIP_REGISTRY =
  /^(?:index-url|pypi-url|extra-index-url|find-links|trusted-host|config-file|proxy|no-index)$/;
const PIP_PROTECTION = /^(?:only-binary|no-binary|uploaded-prior-to|isolated)$/;
const UV_REGISTRY =
  /^(?:index|default-index|index-url|extra-index-url|find-links|config-file|insecure-host|allow-insecure-host|torch-backend|no-config)$/;
const UV_PROTECTION =
  /^(?:exclude-newer|exclude-newer-package|no-build|no-build-package|no-binary|no-binary-package|only-binary)$/;

export function pipKey(name: string): Protection | undefined {
  const key = name.toLowerCase().replace(/_/g, "-").replace(/^.*\./, "");
  if (PIP_REGISTRY.test(key)) return "registry";
  if (PIP_PROTECTION.test(key)) return "protection";
  return undefined;
}

export function uvKey(name: string): Protection | undefined {
  const key = name.toLowerCase().replace(/_/g, "-");
  if (UV_REGISTRY.test(key)) return "registry";
  if (UV_PROTECTION.test(key)) return "protection";
  return undefined;
}

const TRUE = /^(?:1|true|yes|on)$/i;

/** Variável de ambiente protegida. `value` undefined: a variável está sendo apagada. */
export function envKey(name: string, value: string | undefined): Protection | undefined {
  const key = name.toLowerCase();
  if (key.startsWith("vibe_dome_")) return "protection";
  if (key.startsWith("npm_config_")) {
    const npm = key.slice("npm_config_".length);
    // Reforçar a proteção pode: npm_config_ignore_scripts=true.
    if (npm === "ignore_scripts" && value !== undefined && TRUE.test(value)) return undefined;
    return npmKey(npm);
  }
  if (key.startsWith("pip_")) {
    if (key === "pip_only_binary" && value === ":all:") return undefined;
    return pipKey(key.slice("pip_".length));
  }
  if (key.startsWith("uv_")) {
    if (key === "uv_no_build" && value !== undefined && TRUE.test(value)) return undefined;
    return uvKey(key.slice("uv_".length));
  }
  return undefined;
}
