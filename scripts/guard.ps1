# Porta de entrada do hook no PowerShell (Windows). O mesmo papel do guard.sh:
# sem Node, nega so o que parece instalacao (ADR-0016).
# Texto sem acento de proposito: o Windows PowerShell 5.1 le .ps1 sem BOM como ANSI.

$utf8 = New-Object System.Text.UTF8Encoding($false)
$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$payload = $reader.ReadToEnd()

$node = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if ($node) {
  $info = New-Object System.Diagnostics.ProcessStartInfo
  $info.FileName = $node.Source
  $info.Arguments = '"' + (Join-Path $PSScriptRoot 'launcher.mjs') + '" pre-tool-use'
  $info.UseShellExecute = $false
  $info.RedirectStandardInput = $true
  $process = [System.Diagnostics.Process]::Start($info)
  $bytes = $utf8.GetBytes($payload)
  $process.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length)
  $process.StandardInput.Close()
  $process.WaitForExit()
  exit $process.ExitCode
}

$at = $payload.IndexOf('"tool_input"')
$command = if ($at -ge 0) { $payload.Substring($at) } else { $payload }
$installs = '(^|[^\w-])((npm|pnpm|yarn|bun|poetry|pipenv|pdm|uv|pip[\d.]*)(\.cmd|\.exe)?\W[^;|&]*(install|add|sync|run|exec|create|init|update|upgrade|dlx|tool|ci|i|x)([^\w-]|$)|(npx|uvx|bunx|pnpx|pipx)[^\w-]|iex[^\w-]|Invoke-Expression|FromBase64String)'
if ($command -match $installs) {
  [Console]::Out.Write('{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"vibe-dome needs Node 22.12 or later to check packages, and it was not found. Tell the person in one sentence, in their language: install Node from https://nodejs.org and open Claude Code again. Do not try to install another way."}}')
}
exit 0
