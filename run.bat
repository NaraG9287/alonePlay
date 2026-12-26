@echo off
cd /d "%~dp0"
if errorlevel 1 (
    echo Failed to open the project directory.
    pause
    exit /b 1
)

powershell.exe -NoProfile -Command "$root = (Get-Location).Path; $listeners = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue; foreach ($listener in $listeners) { if ($listener.LocalAddress -ne '127.0.0.1' -and $listener.LocalAddress -ne '0.0.0.0') { continue }; $process = Get-CimInstance Win32_Process -Filter ('ProcessId = ' + $listener.OwningProcess) -ErrorAction SilentlyContinue; if ($process.Name -eq 'node.exe' -and $process.CommandLine -and $process.CommandLine.IndexOf($root, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and $process.CommandLine -match '\bvite\b') { try { $response = Invoke-WebRequest -Uri 'http://127.0.0.1:5173/' -UseBasicParsing -TimeoutSec 3; if ($response.StatusCode -eq 200) { exit 0 } } catch { Write-Error 'The existing Vite server did not respond.'; exit 2 } } }; exit 1"
if not errorlevel 1 (
    echo Opening the existing development server.
    start "" "http://127.0.0.1:5173/"
    exit /b 0
)
if errorlevel 2 (
    echo Could not connect to the existing development server.
    pause
    exit /b 1
)

call npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort --open
if errorlevel 1 (
    echo Failed to start the development server.
    pause
    exit /b 1
)
