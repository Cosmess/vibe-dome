# vibe-dome

[Português](https://github.com/Cosmess/vibe-dome/blob/main/README.md) · **English** · [中文](https://github.com/Cosmess/vibe-dome/blob/main/README.zh-CN.md) · [Русский](https://github.com/Cosmess/vibe-dome/blob/main/README.ru.md)

**The iron dome for vibe coders.**

Like a missile defense system, vibe-dome detects and intercepts fake, malicious or AI-hallucinated packages before they land in your project. You keep asking; the AI keeps installing; anything hostile gets shot down on the way.

Install the plugin in Claude Code and you're done. No configuration, no extra command, no docs to read.

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](https://github.com/Cosmess/vibe-dome/blob/main/LICENSE)

> **Status:** version 0.1, the first one. It works in Claude Code with npm, pip and uv; it has not been tested with the PowerShell tool on Windows yet. Real progress, with evidence, is tracked in [`docs/progress.md`](https://github.com/Cosmess/vibe-dome/blob/main/docs/progress.md) (in Portuguese).

## The problem

You ask the agent to "install axios" and type `axxios`. Or the AI itself makes up a name that looks right. The agent runs `npm install` without hesitation, and a fake package with a backdoor lands in your project, with access to your files, tokens and environment variables.

Vibe coders accept whatever the AI installs without reading it. That is exactly who fake-package publishers are targeting.

## How it intercepts

```
You: "install axxios"
Claude: npm install axxios
vibe-dome: I stopped the install: `axxios` looks like an imitation of `axios`. Did you mean `axios`?
You: "yes"
Claude: npm install axios   ✓
```

When everything is fine, vibe-dome stays silent: the install proceeds with no warning and no question. The first check took up to 13 seconds in the projects we measured; repeated, under 2.

| Threat | Example | What happens |
|---|---|---|
| Imitation of a popular package | `axxios` instead of `axios` | Blocked, with the right name suggested |
| Known malware | `axois` (`MAL-2025-15245`) | Blocked; not even an exception releases it |
| Package that does not exist | a name made up by the AI | Blocked |
| Import name used as package name | `cv2`, `sklearn` | Blocked, suggesting `opencv-python`, `scikit-learn` |
| Freshly hijacked version | `axios@1.14.1`, removed from npm | Blocked; resolution never picks versions younger than 3 days |
| Brand-new, barely used package | published yesterday | Blocked |
| Install script | `postinstall`, `setup.py` | Scripts disabled in Claude sessions |
| Untrusted source | git URL, tarball, swapped registry | Blocked |

The rules apply to the whole dependency tree, not only to the requested package.

## Installation

Requires [Node](https://nodejs.org) 22.12 or later. Inside Claude Code:

```
/plugin marketplace add Cosmess/vibe-dome
/plugin install vibe-dome
```

That's it. Open Claude Code again, and a single line confirms the dome is active. To see a block, ask Claude to "install `@vibe-dome/canary`", our test package. To remove it, use `/plugin uninstall vibe-dome`.

## CLI in the terminal (from source)

Nobody needs it to be protected. Requires Node 22.12 or later and pnpm. The CLI only queries npm, PyPI and OSV metadata; nothing is installed.

```bash
git clone https://github.com/Cosmess/vibe-dome && cd vibe-dome
pnpm install --frozen-lockfile && pnpm build
node packages/cli/dist/bin.js check npm axxios      # axios lookalike: blocked
node packages/cli/dist/bin.js check pypi cv2        # import name: suggests opencv-python
node packages/cli/dist/bin.js scan --cwd ../meu-app # malware in installed versions
node packages/cli/dist/bin.js doctor                # is the plugin installed and blocking?
node packages/cli/dist/bin.js allow npm my-package  # allow one package version; only you, in a terminal
node packages/cli/dist/bin.js remove                # remove the plugin and delete ~/.vibe-dome
```

`check` verifies the package and the dependencies that would come with it; `scan` looks for known malware in the versions your project already has (`package-lock.json`, `uv.lock` or `requirements.txt`). Exit codes: `0` allowed, `1` blocked, `2` error; `--json` prints the full result and `--offline` decides from the local list only. Messages are in Portuguese or English, depending on the language of Claude Code or of the computer.

To try a change to the hook, build the plugin and open Claude Code with it:

```bash
pnpm build:plugin
claude --plugin-dir plugins/claude-code
```

The hook checks and blocks, applies the 3-day cutoff (npm and pip) and stops unknown install scripts. With uv, the 3-day cutoff applies to the requested package, not to its dependencies.

## What version 0.1 covers

| Item | Coverage |
|---|---|
| Agent | Claude Code |
| Node | npm (`npm`, `npx`) |
| Python | pip and uv |
| Systems | Windows, macOS and Linux |

`pnpm`, `yarn`, `bun` and `poetry` are not analyzed yet. So they don't become a shortcut, vibe-dome denies those commands in Claude Code and explains that you can run them in your own terminal.

## Principles

- **Code decides, not AI.** No language model decides whether a package is safe. If the agent is tricked, the block still holds ([ADR-0002](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/0002-decisao-deterministica-o-llm-so-explica.md)).
- **When in doubt, block.** Errors, timeouts or unparseable commands result in a block ([ADR-0004](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/0004-falha-fechada-e-so-allow-ou-deny.md)).
- **Only a human grants exceptions.** The agent never releases a blocked package.
- **Few false positives is a requirement.** Every false positive is measured and becomes a test case.
- **Zero bureaucracy.** Installing the plugin is the only step ([ADR-0006](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/0006-zero-burocracia-plugin-e-o-unico-passo.md)).
- **No telemetry.** Nothing leaves your machine besides the queries to the registries and to OSV.
- **No 100% promise.** The README and the messages state what was measured.

## Known limits

- In version 0.1, only installs requested by Claude Code are seen. Installs run by scripts (`bash setup.sh`), from the terminal or by other agents go straight through. A local proxy is planned for later.
- Malicious code that only runs on `import` is blocked only if it is reported in OSV, or if the package is new and barely used.
- An old fake package with an original name can get through.
- Lovable, Bolt and Replit install on their own servers, out of the plugin's reach.
- A process with full access to the machine can turn vibe-dome off.

The [threat model](https://github.com/Cosmess/vibe-dome/blob/main/docs/threat-model.md) details each path, its control and the remaining risk.

## Roadmap

| Stage | Content |
|---|---|
| 0 | Foundation: monorepo, CI, threat model, test cases |
| 1 | Rules core and CLI (`check`, `scan`) |
| 2 | Claude Code hook and self-protection |
| 3 | Plugin and **version 0.1** |
| Later | pnpm, yarn, bun and poetry; Codex, Copilot and Cursor; local proxy; GitHub Action; public benchmark |

Details in [`ROADMAP.md`](https://github.com/Cosmess/vibe-dome/blob/main/ROADMAP.md).

## Documentation

The project documentation is written in Portuguese.

- [Specification](https://github.com/Cosmess/vibe-dome/blob/main/docs/SPEC.md)
- [Architecture](https://github.com/Cosmess/vibe-dome/blob/main/docs/architecture.md)
- [Threat model](https://github.com/Cosmess/vibe-dome/blob/main/docs/threat-model.md)
- [Architecture decision records (ADRs)](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/README.md)
- [Progress](https://github.com/Cosmess/vibe-dome/blob/main/docs/progress.md)

## Contributing

Read [`CONTRIBUTING.md`](https://github.com/Cosmess/vibe-dome/blob/main/CONTRIBUTING.md). Found a fake package that got through, or a legitimate package that was blocked? Open an issue: every bypass and every false positive becomes a test case. Vulnerabilities in vibe-dome itself must be reported privately, as described in [`SECURITY.md`](https://github.com/Cosmess/vibe-dome/blob/main/SECURITY.md).

## License

[Apache-2.0](https://github.com/Cosmess/vibe-dome/blob/main/LICENSE). Copyright 2026 Cosme Sousa and contributors.
