$ErrorActionPreference = "Stop"
$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$VenvPython = Join-Path $Root ".venv\Scripts\python.exe"
$Pnpm = (Get-Command pnpm.cmd -ErrorAction Stop).Source

Write-Host "==> 后端 pytest"
Push-Location (Join-Path $Root "backend")
try {
    & $VenvPython -m pytest tests -q
    if ($LASTEXITCODE -ne 0) { throw "pytest 失败" }
}
finally { Pop-Location }

Write-Host "==> 前端 vitest"
& $Pnpm --dir (Join-Path $Root "frontend") test
if ($LASTEXITCODE -ne 0) { throw "vitest 失败" }

Write-Host "==> 前端生产构建"
& $Pnpm --dir (Join-Path $Root "frontend") build
if ($LASTEXITCODE -ne 0) { throw "前端构建失败" }

Write-Host "全部检查通过。"
