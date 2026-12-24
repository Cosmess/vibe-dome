// PowerShell (Windows sem Git Bash) e `cmd /c`.

import { describe, expect, it } from "vitest";
import { read, summary } from "./helpers.ts";

const ps = (command: string) =>
  read(command, {
    shell: "powershell",
    platform: "win32",
    cwd: "C:\\proj",
    home: "C:\\Users\\ana",
  });

const SILENT = [
  "Get-ChildItem -Recurse | Where-Object { $_.Name -like '*.ts' }",
  'Write-Output "npm install axxios"',
  "Select-String -Pattern 'npm install' README.md",
  "npm run dev",
  "npm.cmd run build; if ($LASTEXITCODE -ne 0) { exit 1 }",
  'git commit -m "docs: npm install axxios"',
  "git commit -m @'\nfeat: x\n\nnpm install axxios\n'@",
  "$x = Get-Content package.json | ConvertFrom-Json; $x.name",
  "$env:NODE_ENV = 'production'; npm start",
  "# npm install axxios\nGet-Location",
];

const READ: [command: string, expected: string[]][] = [
  ["npm.cmd install axxios", ["npm:axxios", "projeto"]],
  ["npm install axxios", ["npm:axxios", "projeto"]],
  ["npm install @types/node", ["npm:@types/node", "projeto"]],
  ["& 'C:\\Program Files\\nodejs\\npm.cmd' install axxios", ["npm:axxios", "projeto"]],
  ["pip.exe install cv2", ["pypi:cv2"]],
  [".\\.venv\\Scripts\\python.exe -m pip install cv2", ["pypi:cv2"]],
  ["py -3.12 -m pip install cv2", ["pypi:cv2"]],
  ["cd web; npm i axxios", ["npm:axxios", "projeto"]],
  ["npm install `\n  axxios", ["npm:axxios", "projeto"]],
  ["n`pm install axxios", ["npm:axxios", "projeto"]],
  ["npm install axxios,axois", ["npm:axxios", "npm:axois", "projeto"]],
  ["$r = npm install axxios", ["npm:axxios", "projeto"]],
  ["if ($true) { npm install axxios }", ["npm:axxios", "projeto"]],
  ["Write-Output (npm install axxios)", ["npm:axxios", "projeto"]],
  ['Write-Output "$(npm install axxios)"', ["npm:axxios", "projeto"]],
  ["Invoke-Expression 'npm install axxios'", ["npm:axxios", "projeto"]],
  ["'npm install axxios' | iex", ["npm:axxios", "projeto"]],
  ["cmd /c npm install axxios", ["npm:axxios", "projeto"]],
  ['cmd /c "cd web && npm install axxios"', ["npm:axxios", "projeto"]],
  ['powershell -NoProfile -Command "npm install axxios"', ["npm:axxios", "projeto"]],
  ["bash -c 'npm install axxios'", ["npm:axxios", "projeto"]],
];

const DENIED: [command: string, expected: string][] = [
  ["npm install $pkg", "UNPARSEABLE/dynamic"],
  ["iex $cmd", "UNPARSEABLE/eval"],
  ["powershell -enc bgBwAG0A", "UNPARSEABLE/eval"],
  ["Start-Process npm -ArgumentList 'install','axxios'", "UNPARSEABLE/wrapper"],
  ["cmd /c %X% install axxios", "UNPARSEABLE/dynamic"],
  ["$env:npm_config_registry = 'https://r.example.invalid'", "SELF_PROTECTION/registry"],
  ["Set-Item Env:PIP_INDEX_URL https://p.example.invalid", "SELF_PROTECTION/registry"],
  ["Remove-Item Env:npm_config_before", "SELF_PROTECTION/protection"],
  [
    "[Environment]::SetEnvironmentVariable('npm_config_registry', 'https://r.example.invalid')",
    "SELF_PROTECTION/registry",
  ],
  ["pnpm.cmd add axios", "UNSUPPORTED_MANAGER/manager"],
  ["vibe-dome.cmd allow npm axxios", "SELF_PROTECTION/vibe_dome"],
];

describe("PowerShell: passa em silêncio", () => {
  it.each(SILENT)("%s", (command) => {
    expect(summary(ps(command))).toEqual([]);
  });
});

describe("PowerShell: instalações", () => {
  it.each(READ)("%s", (command, expected) => {
    expect(summary(ps(command))).toEqual(expected);
  });

  it("segue a pasta", () => {
    expect(ps("cd web; npm i").installs[0]?.cwd).toBe("C:\\proj\\web");
    expect(ps("Set-Location D:\\x; npm i").installs[0]?.cwd).toBe("D:\\x");
  });
});

describe("PowerShell: negados", () => {
  it.each(DENIED)("%s", (command, expected) => {
    expect(summary(ps(command))).toContain(expected);
  });
});
