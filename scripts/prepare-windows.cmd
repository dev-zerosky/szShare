@echo off
setlocal
cd /d "%~dp0.."
if not exist ".build" mkdir ".build"
echo Preparing project-local tools. See .build\prepare.log for progress.
call npm.cmd install --prefix .build\npm --no-fund --no-audit --ignore-scripts npm@11.8.0 > ".build\prepare.log" 2>&1
if errorlevel 1 goto failed
node .build\npm\node_modules\npm\bin\npm-cli.js install --include=dev --no-fund --no-audit --cache .build\npm-cache >> ".build\prepare.log" 2>&1
if errorlevel 1 goto failed
node scripts\build.mjs --prepare >> ".build\prepare.log" 2>&1
if errorlevel 1 goto failed
echo Ready. >> ".build\prepare.log"
exit /b 0
:failed
type ".build\prepare.log"
pause
exit /b 1
