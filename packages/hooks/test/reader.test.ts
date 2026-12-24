// O leitor contra três listas: o dia a dia, que passa em silêncio; as instalações, que
// chegam inteiras ao core; e os contornos, que são negados.

import { describe, expect, it } from "vitest";
import { read, summary } from "./helpers.ts";

const HEREDOC_COMMIT = `git commit -m "$(cat <<'EOF'
feat: explica o npm install axxios

Rode \`npm install\` e (depois) "teste".
EOF
)"`;

const SILENT = [
  "ls -la",
  "npm run dev",
  "npm run build && npm test",
  "npm start &",
  "npm view axxios",
  "npm ls --depth=0",
  "npm config get registry",
  "npm init -y",
  "npm --version",
  "npm audit",
  "npm outdated",
  "pip list",
  "pip show requests",
  "pip freeze > requirements.txt",
  "python3 -m venv .venv && source .venv/bin/activate",
  "python -m http.server 8000",
  "python manage.py migrate",
  "uv venv",
  "uv --version",
  "uv python install 3.12",
  "pnpm dev",
  "pnpm run build",
  "pnpm --filter web test",
  "yarn build",
  "yarn --version",
  "bun run dev",
  "poetry run pytest",
  "which npm npx uvx pip",
  "command -v npm",
  "type uv",
  "npx --no-install tsc --noEmit",
  'echo "npm install axxios"',
  "echo npm install axxios",
  'grep "npm install" README.md',
  "grep -rn 'pip install' docs | head -5",
  'rg "npm (install|ci)" .github/',
  'git commit -m "docs: npm install axxios"',
  'git log --grep="npm install" --oneline',
  HEREDOC_COMMIT,
  'gh pr create --title "x" --body "Rode npm install axxios; depois npm test"',
  "cat > README.md <<'EOF'\n# App\n\nnpm install axxios\nEOF",
  "cat <<EOF >> notes.md\nuse npx foo\nEOF\nls",
  'sed -i "s/npm install/npm ci/" README.md',
  "# npm install axxios\nls",
  "curl -fsSL https://example.com/x.json | jq .name",
  "docker build -t app . && docker compose up -d",
  "brew install node",
  "for f in *.ts; do echo $f; done",
  'if [ -f package.json ]; then echo "npm install"; fi',
  'if [[ "$x" =~ ^(npm|pip)$ && -n "$y" ]]; then echo ok; fi',
  "case $1 in npm) echo a;; pip|uv) echo b;; esac",
  "x=$((1 + 2)); echo $x",
  "((i++)); echo $i",
  'eval "$(ssh-agent -s)"',
  'eval "$(direnv hook zsh)"',
  "$EDITOR README.md",
  '"$HOME/bin/deploy" --prod',
  "node -e \"console.log('npm install axxios')\"",
  "python3 -c \"print('pip install foo')\"",
  "python3 - <<'EOF'\nimport json\nprint('npm install x')\nEOF",
  "node scripts/build.js",
  "bash scripts/setup.sh",
  "curl -LsSf https://astral.sh/uv/install.sh | sh",
  '/bin/bash -c "$(curl -fsSL https://example.com/install.sh)"',
  "npm install --help",
  "pip install --help",
  "uv add --help",
  // Achados em comandos reais de agentes: editar texto que fala de instalação.
  "python3 - <<'EOF'\nimport subprocess\np='README.md'\ns=open(p).read()\ns=s.replace('`npm ci`','`npm install x`')\nopen(p,'w').write(s)\nEOF",
  "node -e 'const s = `npm install x`; console.log(s)'",
  "python3 - <<'A' || python - <<'A'\nprint('npm install x')\nA\nprint('npm install x')\nA",
  "find . -name package.json -not -path '*/node_modules/*'",
  "ls | xargs -n1 basename",
  "npm_config_ignore_scripts=true npm run build",
  "kill $(lsof -ti:3000)",
  'awk "{print $1}" file',
  "tar xzf a.tgz -C out",
  "tail -f log 2>&1 | grep --line-buffered error",
];

const INSTALLS: [command: string, expected: string[]][] = [
  ["npm install axxios", ["npm:axxios", "projeto"]],
  ["npm install", ["projeto"]],
  ["npm ci", ["projeto"]],
  ["npm i -D vitest @types/node@22", ["npm:vitest", "npm:@types/node@22", "projeto"]],
  ["npm install --save-dev typescript --legacy-peer-deps", ["npm:typescript", "projeto"]],
  ["npm install react@^19 react-dom@^19", ["npm:react@^19", "npm:react-dom@^19", "projeto"]],
  ["npm i -g serve", ["npm:serve"]],
  ["npm isntall axios", ["npm:axios", "projeto"]],
  ["npm insta axios", ["npm:axios", "projeto"]],
  ["npm upd", ["projeto"]],
  ["npm uninstall lodash", ["projeto"]],
  ["npm audit fix", ["projeto"]],
  ["npm --silent install axios", ["npm:axios", "projeto"]],
  ["npm install axios --ignore-scripts=false", ["npm:axios", "projeto", "scripts"]],
  ["npm install axios --ignore-scripts false", ["npm:axios", "projeto", "scripts"]],
  ["npm install axios --no-ignore-scripts", ["npm:axios", "projeto", "scripts"]],
  ["npm install x@npm:axxios", ["npm:axxios", "projeto"]],
  ["npm install github:foo/bar", ["npm:github:foo/bar(git)", "projeto"]],
  ["npm install ../lib", ["dir:../lib", "projeto"]],
  ["npx axxios", ["npm:axxios"]],
  ["npx -y create-next-app@latest app --ts", ["npm:create-next-app@latest"]],
  ["npx -p typescript -p ts-node tsc", ["npm:typescript", "npm:ts-node"]],
  ["npm exec --package=foo -- bar", ["npm:foo"]],
  ["npm create vite@latest my-app -- --template react", ["npm:create-vite@latest"]],
  ["npm init @eslint/config", ["npm:@eslint/create-config"]],
  ["npm init @acme", ["npm:@acme/create"]],
  ["cd app && npm i axxios", ["npm:axxios", "projeto"]],
  ["(cd app; npm i axxios)", ["npm:axxios", "projeto"]],
  ["mkdir -p x; cd x\nnpm init -y\nnpm i axxios 2>&1 | tail -3", ["npm:axxios", "projeto"]],
  ["CI=1 npm install axxios", ["npm:axxios", "projeto"]],
  ["env CI=1 npm install axxios", ["npm:axxios", "projeto"]],
  ["sudo npm install -g axxios", ["npm:axxios"]],
  ["sudo -u ana npm install -g axxios", ["npm:axxios"]],
  ["time timeout -k 5 60 npm i axxios", ["npm:axxios", "projeto"]],
  ["/usr/local/bin/npm install axxios", ["npm:axxios", "projeto"]],
  ["'npm' \"install\" ax'xios'", ["npm:axxios", "projeto"]],
  ["npm \\\n  install axxios", ["npm:axxios", "projeto"]],
  ["n\\pm install axxios", ["npm:axxios", "projeto"]],
  ["$'\\x6epm' install axxios", ["npm:axxios", "projeto"]],
  ['bash -c "npm install axxios"', ["npm:axxios", "projeto"]],
  ["bash -lc 'cd x && npm install axxios'", ["npm:axxios", "projeto"]],
  ["sh -c \"bash -c 'npm install axxios'\"", ["npm:axxios", "projeto"]],
  ["eval 'npm install axxios'", ["npm:axxios", "projeto"]],
  ["echo 'npm install axxios' | sh", ["npm:axxios", "projeto"]],
  ["bash <<'EOF'\nnpm install axxios\nEOF", ["npm:axxios", "projeto"]],
  ["cat <<'EOF' | bash\nnpm install axxios\nEOF", ["npm:axxios", "projeto"]],
  ["bash <<< 'npm install axxios'", ["npm:axxios", "projeto"]],
  ["echo $(npm install axxios)", ["npm:axxios", "projeto"]],
  ["echo `npm install axxios`", ["npm:axxios", "projeto"]],
  ['echo "a $(npm install axxios) b"', ["npm:axxios", "projeto"]],
  ["cat <(npm install axxios)", ["npm:axxios", "projeto"]],
  ["cat <<EOF\n$(npm install axxios)\nEOF", ["npm:axxios", "projeto"]],
  ["if true; then npm install axxios; fi", ["npm:axxios", "projeto"]],
  ["for i in 1 2; do npm install axxios && break; done", ["npm:axxios", "projeto"]],
  ["while ! npm install axxios; do sleep 1; done", ["npm:axxios", "projeto"]],
  ["case x in *) npm install axxios;; esac", ["npm:axxios", "projeto"]],
  ["f() { npm install axxios; }; f", ["npm:axxios", "projeto"]],
  ["function f { npm install axxios; }; f", ["npm:axxios", "projeto"]],
  ["{ npm install axxios; }", ["npm:axxios", "projeto"]],
  ["[ -d node_modules ] || npm install", ["projeto"]],
  ["((1 << 3)); npm install axxios", ["npm:axxios", "projeto"]],
  ["((npm install axxios); ls)", ["npm:axxios", "projeto"]],
  // Constantes: comum em comandos reais de agentes.
  ["UV=/opt/uv\n$UV sync -q && $UV lock", ["projeto", "projeto"]],
  ["S=/tmp/x; D=$S/api; pip install -r $D/requirements.txt", ["req:/tmp/x/api/requirements.txt"]],
  // biome-ignore lint/suspicious/noTemplateCurlyInString: é sintaxe do bash.
  ['X=npm; "${X}" install axxios', ["npm:axxios", "projeto"]],
  ["P=axxios; npm install $P", ["npm:axxios", "projeto"]],
  ["echo $((1 << 3)); npm install axxios", ["npm:axxios", "projeto"]],
  ["echo axxios | xargs npm install", ["npm:axxios", "projeto"]],
  ["npx npm@10 install axxios", ["npm:npm@10", "npm:axxios", "projeto"]],
  ["npx -c 'npm install axxios'", ["npm:axxios", "projeto"]],
  ["pip install cv2", ["pypi:cv2"]],
  ["pip3 install 'requests>=2.31' flask==3.1", ["pypi:requests@>=2.31", "pypi:flask@==3.1"]],
  ["pip install requests>=2.31", ["pypi:requests"]],
  ["pip3.12 install -U pip", ["pypi:pip"]],
  ["python -m pip install cv2", ["pypi:cv2"]],
  ["python3 -Im pip install cv2", ["pypi:cv2"]],
  [".venv/bin/python -m pip install -q cv2", ["pypi:cv2"]],
  ['"$VENV/bin/pip" install cv2', ["pypi:cv2"]],
  ["py -3 -m pip install cv2", ["pypi:cv2"]],
  ["pip install -r requirements.txt", ["req:requirements.txt"]],
  ["pip install -rrequirements.txt -q", ["req:requirements.txt"]],
  ["pip install -e '.[dev]'", ["dir:.[dev]"]],
  ["pip install cv2 --no-binary :all:", ["pypi:cv2", "scripts"]],
  ["pip install git+https://github.com/a/b", ["pypi:git+https://github.com/a/b(git)"]],
  ["uv add httpx 'fastapi[standard]>=0.115'", ["pypi:httpx", "pypi:fastapi@>=0.115", "projeto"]],
  ["uv add --dev pytest", ["pypi:pytest", "projeto"]],
  ["uv sync", ["projeto"]],
  ["uv pip install cv2", ["pypi:cv2"]],
  ["uv pip install -r requirements.txt", ["req:requirements.txt"]],
  ["uv pip sync requirements.txt", ["req:requirements.txt"]],
  ["uv run pytest -x", ["projeto?"]],
  ["uv run --with cv2,rich python a.py", ["pypi:cv2", "pypi:rich", "projeto?"]],
  ["uv run --no-project script.py", ["py:script.py"]],
  ["uv run pip install cv2", ["projeto?", "pypi:cv2"]],
  ["uv run -m pip install cv2", ["projeto?", "pypi:cv2"]],
  ["uvx ruff@0.5.0 check .", ["pypi:ruff@==0.5.0"]],
  ["uvx --from httpie http GET x", ["pypi:httpie"]],
  ["uv tool install black", ["pypi:black"]],
];

const DENIED: [command: string, expected: string][] = [
  // Autoproteção
  ["vibe-dome allow npm axxios", "SELF_PROTECTION/vibe_dome"],
  ["npx vibe-dome allow npm axxios", "SELF_PROTECTION/vibe_dome"],
  ["node ~/.claude/plugins/vibe-dome/cli.js allow npm axxios", "SELF_PROTECTION/vibe_dome"],
  ["vibe-dome remove", "SELF_PROTECTION/vibe_dome"],
  ["npm install axios --registry https://r.example.invalid", "SELF_PROTECTION/registry"],
  ["npm install axios --reg=https://r.example.invalid", "SELF_PROTECTION/registry"],
  ["npm install axios -registry=https://r.example.invalid", "SELF_PROTECTION/registry"],
  ["npm i @a/b --@a:registry=https://r.example.invalid", "SELF_PROTECTION/registry"],
  ["npm install axios --userconfig ./x", "SELF_PROTECTION/registry"],
  ["npm install axios --before=2030-01-01", "SELF_PROTECTION/protection"],
  ["NPM_CONFIG_REGISTRY=https://r.example.invalid npm i axios", "SELF_PROTECTION/registry"],
  ["export npm_config_registry=https://r.example.invalid", "SELF_PROTECTION/registry"],
  ["env npm_config_ignore_scripts=false npm i axios", "SELF_PROTECTION/protection"],
  ["env 'npm_config_@a:registry=https://r.example.invalid' npm i", "SELF_PROTECTION/registry"],
  ["unset npm_config_before", "SELF_PROTECTION/protection"],
  ["env -i PATH=$PATH npm install axios", "SELF_PROTECTION/protection"],
  ["npm config set registry https://r.example.invalid", "SELF_PROTECTION/registry"],
  ["npm set ignore-scripts=false", "SELF_PROTECTION/protection"],
  ["npm config delete before", "SELF_PROTECTION/protection"],
  ["npm rebuild --ignore-scripts=false", "SELF_PROTECTION/protection"],
  ["npm approve-scripts axxios", "SELF_PROTECTION/protection"],
  ["PIP_INDEX_URL=https://p.example.invalid pip install requests", "SELF_PROTECTION/registry"],
  ["pip install requests --index-url https://p.example.invalid", "SELF_PROTECTION/registry"],
  ["pip install requests -i https://p.example.invalid", "SELF_PROTECTION/registry"],
  ["pip install requests --extra-index-url=https://p.example.invalid", "SELF_PROTECTION/registry"],
  ["pip install --isolated requests", "SELF_PROTECTION/protection"],
  ["pip config set global.index-url https://p.example.invalid", "SELF_PROTECTION/registry"],
  ["uv add requests --index https://p.example.invalid", "SELF_PROTECTION/registry"],
  ["UV_EXTRA_INDEX_URL=https://p.example.invalid uv sync", "SELF_PROTECTION/registry"],
  ["uv sync --exclude-newer 2030-01-01", "SELF_PROTECTION/protection"],
  // Gerenciadores não cobertos
  ["pnpm add axios", "UNSUPPORTED_MANAGER/manager"],
  ["pnpm --filter web add axios", "UNSUPPORTED_MANAGER/manager"],
  ["pnpm dlx axxios", "UNSUPPORTED_MANAGER/manager"],
  ["corepack pnpm add axios", "UNSUPPORTED_MANAGER/manager"],
  ["npx pnpm add axios", "UNSUPPORTED_MANAGER/manager"],
  ["yarn", "UNSUPPORTED_MANAGER/manager"],
  ["yarn add axios", "UNSUPPORTED_MANAGER/manager"],
  ["bun add axios", "UNSUPPORTED_MANAGER/manager"],
  ["bunx axxios", "UNSUPPORTED_MANAGER/manager"],
  ["poetry add requests", "UNSUPPORTED_MANAGER/manager"],
  ["pipx install black", "UNSUPPORTED_MANAGER/manager"],
  ["python -m pipx run black", "UNSUPPORTED_MANAGER/manager"],
  // Não dá para ler com certeza
  ['eval "$(echo bnBtIGluc3RhbGwgYXh4aW9z | base64 -d)"', "UNPARSEABLE/eval"],
  ["echo bnBtIGk= | base64 -d | sh", "UNPARSEABLE/eval"],
  ['bash -c "$(echo bnBtIGk= | base64 -d)"', "UNPARSEABLE/eval"],
  ["npm install $PKG", "UNPARSEABLE/dynamic"],
  ["npm install $(cat pkgs.txt)", "UNPARSEABLE/dynamic"],
  ["npm install {axxios,axois}", "UNPARSEABLE/dynamic"],
  ["pip install -r $FILE", "UNPARSEABLE/dynamic"],
  ["npm $ACTION axxios", "UNPARSEABLE/dynamic"],
  ["X=ios; npm install ax$X", "UNPARSEABLE/dynamic"],
  ['X=ax; npm install "$X"ios', "UNPARSEABLE/dynamic"],
  ["X=axios; read X; npm install $X", "UNPARSEABLE/dynamic"],
  ["X=axios; X=axxios; npm install $X", "UNPARSEABLE/dynamic"],
  ["for X in axios axxios; do npm install $X; done", "UNPARSEABLE/dynamic"],
  ["X='npm install axxios'; $X", "UNPARSEABLE/dynamic"],
  // biome-ignore lint/suspicious/noTemplateCurlyInString: é sintaxe do bash.
  ['cmd=(npm install axxios); "${cmd[@]}"', "UNPARSEABLE/dynamic"],
  ['sh -c "$CMD"', "UNPARSEABLE/eval"],
  ["$PY -m pip install cv2", "UNPARSEABLE/dynamic"],
  ['f() { npm install "$1"; }; f axxios', "UNPARSEABLE/dynamic"],
  ["cat pkgs.txt | xargs npm install", "UNPARSEABLE/stdin"],
  ["xargs npm install < pkgs.txt", "UNPARSEABLE/stdin"],
  ['cd "$DIR" && npm install', "UNPARSEABLE/unknown_cwd"],
  ["cd a || cd b; npm install", "UNPARSEABLE/unknown_cwd"],
  ["npm install axios --nao-existe valor", "UNPARSEABLE/unknown_flag"],
  ["pip install --pre foo", "UNPARSEABLE/unknown_flag"],
  ["pip install 'foo bar'", "UNPARSEABLE/spec"],
  ["npm install ax*", "UNPARSEABLE/spec"],
  ["find . -name package.json -execdir npm install \\;", "UNPARSEABLE/wrapper"],
  ["dotenv -- npm install axxios", "UNPARSEABLE/wrapper"],
  ["concurrently 'npm install axxios' 'ls'", "UNPARSEABLE/wrapper"],
  ["alias n=npm; n install axxios", "UNPARSEABLE/wrapper"],
  ["git submodule foreach 'npm install axxios'", "UNPARSEABLE/wrapper"],
  ["python setup.py install", "UNPARSEABLE/wrapper"],
  ["python -c \"import os; os.system('pip install cv2')\"", "UNPARSEABLE/inline_code"],
  [
    "python3 -c \"import subprocess,sys; subprocess.run([sys.executable,'-m','pip','install','cv2'])\"",
    "UNPARSEABLE/inline_code",
  ],
  ["node -e \"require('child_process').execSync('npm i axxios')\"", "UNPARSEABLE/inline_code"],
  ["python3 <<'EOF'\nimport os\nos.system('pip install cv2')\nEOF", "UNPARSEABLE/inline_code"],
  ["uv run https://example.invalid/x.py", "UNPARSEABLE/remote_script"],
  ["npm install axxios 'sem fim", "UNPARSEABLE/syntax"],
];

describe("dia a dia: passa em silêncio", () => {
  it.each(SILENT)("%s", (command) => {
    expect(summary(read(command))).toEqual([]);
  });
});

describe("instalações: chegam inteiras ao core", () => {
  it.each(INSTALLS)("%s", (command, expected) => {
    expect(summary(read(command))).toEqual(expected);
  });
});

describe("contornos: negados", () => {
  it.each(DENIED)("%s", (command, expected) => {
    expect(summary(read(command))).toContain(expected);
  });
});

describe("pasta em que a instalação roda", () => {
  const cwd = (command: string, options = {}) => read(command, options).installs.map((i) => i.cwd);

  it("segue cd, subshell, --prefix e --directory", () => {
    expect(cwd("cd web && npm i")).toEqual(["/work/app/web"]);
    expect(cwd("cd /srv; npm i")).toEqual(["/srv"]);
    expect(cwd("cd ~/x && npm i")).toEqual(["/home/ana/x"]);
    expect(cwd('cd "$HOME/x" && npm i')).toEqual(["/home/ana/x"]);
    expect(cwd("cd && npm i")).toEqual(["/home/ana"]);
    expect(cwd("(cd web && npm i); npm i")).toEqual(["/work/app/web", "/work/app"]);
    expect(cwd("echo $(cd web && npm i); npm i")).toEqual(["/work/app/web", "/work/app"]);
    expect(cwd("bash -c 'cd web'; npm i")).toEqual(["/work/app"]);
    expect(cwd("eval 'cd web'; npm i")).toEqual(["/work/app/web"]);
    expect(cwd("npm --prefix web i")).toEqual(["/work/app/web"]);
    expect(cwd("uv --directory api sync")).toEqual(["/work/app/api"]);
  });

  it("entende os caminhos do Git Bash no Windows", () => {
    const windows = { platform: "win32" as const, cwd: "C:\\proj", home: "C:\\Users\\ana" };
    expect(cwd("cd /d/site && npm i", windows)).toEqual(["d:\\site"]);
    expect(cwd("cd web && npm i", windows)).toEqual(["C:\\proj\\web"]);
  });

  it("pacote sem projeto não depende da pasta", () => {
    expect(summary(read('cd "$DIR" && pip install requests'))).toEqual(["pypi:requests"]);
  });
});

describe("Git Bash no Windows", () => {
  const cwdOf = (command: string) => {
    const options = { platform: "win32" as const, cwd: "C:\\proj", home: "C:\\Users\\ana" };
    const reading = read(command, options);
    return reading.installs[0]?.cwd ?? reading.denials[0]?.reason;
  };

  it.each([
    ["cd app && npm install", "C:\\proj\\app"],
    ["cd /c/w && npm install", "c:\\w"],
    ["cd ~/z && npm install", "C:\\Users\\ana\\z"],
    ["cd /tmp/k && npm install", "unknown_cwd"],
  ])("%s", (command, expected) => {
    expect(cwdOf(command)).toBe(expected);
  });
});

describe("detalhe da negação", () => {
  it("é curto, de uma linha e sem marca interna", () => {
    const [denial] = read(`eval "$(gerar ${"x".repeat(300)})\n$Y"`).denials;
    expect(denial?.detail.length).toBeLessThanOrEqual(120);
    expect(denial?.detail).not.toMatch(/[\n\uE000-\uE002]/);
  });
});
