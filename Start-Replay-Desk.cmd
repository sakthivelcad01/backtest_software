@echo off
setlocal
cd /d "%~dp0"
set "REPLAY_PUBLIC=0"
for /f %%P in ('node --env-file-if-exists=.env -p "Number(process.env.REPLAY_PORT || 4173)"') do set "REPLAY_PORT=%%P"

node -e "require('node:sqlite')" 2>nul
if errorlevel 1 (
 echo Replay Desk needs Node.js 24 with SQLite support.
 pause
 exit /b 1
)
powershell -NoProfile -Command "try { $r=Invoke-RestMethod 'http://127.0.0.1:%REPLAY_PORT%/local-status' -TimeoutSec 2; if($r.mode -eq 'local' -and $r.app -eq 'Replay Desk'){exit 0} }catch{}; exit 1"
if not errorlevel 1 (
 start "" "http://127.0.0.1:%REPLAY_PORT%/workspace"
 exit /b 0
)
set "REPLAY_OPEN_BROWSER=1"
node replay.mjs
if errorlevel 1 pause
