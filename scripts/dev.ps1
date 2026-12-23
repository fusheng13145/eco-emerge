param(
    [int]$BackendPort = 8010,
    [int]$FrontendPort = 5175,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$VenvPython = Join-Path $Root ".venv\Scripts\python.exe"
$LogDir = Join-Path $Root "logs"
New-Item -ItemType Directory -Path $LogDir -Force | Out-Null

if (-not (Test-Path -LiteralPath $VenvPython)) {
    Write-Host "[eco-emerge] 创建 Python 3.11 虚拟环境..."
    py -3 -m venv (Join-Path $Root ".venv")
    & $VenvPython -m pip install -r (Join-Path $Root "backend\requirements.txt")
}

$Pnpm = (Get-Command pnpm.cmd -ErrorAction Stop).Source
$FrontendDir = Join-Path $Root "frontend"
if (-not (Test-Path -LiteralPath (Join-Path $FrontendDir "node_modules"))) {
    Write-Host "[eco-emerge] 安装前端依赖..."
    & $Pnpm --dir $FrontendDir install
}

$env:VITE_BACKEND_URL = "http://127.0.0.1:$BackendPort"
Write-Host "[eco-emerge] 启动后端 http://127.0.0.1:$BackendPort ..."
$Backend = Start-Process -FilePath $VenvPython -ArgumentList '-m','uvicorn','app.main:app','--app-dir','backend','--host','127.0.0.1','--port',"$BackendPort" -WorkingDirectory $Root -PassThru -RedirectStandardOutput (Join-Path $LogDir "backend.out.log") -RedirectStandardError (Join-Path $LogDir "backend.err.log")

Write-Host "[eco-emerge] 启动前端 http://127.0.0.1:$FrontendPort ..."
$Frontend = Start-Process -FilePath $Pnpm -ArgumentList '--dir',$FrontendDir,'dev','--host','127.0.0.1','--port',"$FrontendPort" -WorkingDirectory $Root -PassThru -RedirectStandardOutput (Join-Path $LogDir "frontend.out.log") -RedirectStandardError (Join-Path $LogDir "frontend.err.log")

if (-not $NoBrowser) {
    Start-Sleep -Seconds 3
    Start-Process "http://127.0.0.1:$FrontendPort"
}

Write-Host "[eco-emerge] 服务运行中。按 Ctrl+C 同时停止前后端。"
try {
    while (-not $Backend.HasExited -and -not $Frontend.HasExited) {
        Start-Sleep -Seconds 1
        $Backend.Refresh()
        $Frontend.Refresh()
    }
}
finally {
    foreach ($proc in @($Frontend, $Backend)) {
        if ($proc) {
            try {
                & taskkill.exe /PID $proc.Id /T /F 2>$null | Out-Null
            }
            catch { }
        }
    }
}
