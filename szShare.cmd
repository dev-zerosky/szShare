@echo off
setlocal
cd /d "%~dp0"
for %%D in (ws tweetnacl fflate qrcode-generator) do (
  if not exist "node_modules\%%D\package.json" goto checknpm
)
if exist "node_modules\electron\dist\electron.exe" (
  "node_modules\electron\dist\electron.exe" .
  if errorlevel 1 goto failed
  exit /b 0
)
:checknpm
where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 24 with npm and try again.
  pause
  exit /b 1
)
call npm.cmd install --include=dev --no-audit --no-fund
if errorlevel 1 goto failed
call npm.cmd start
if errorlevel 1 goto failed
exit /b 0

:failed
echo Could not start szShare. Check the error above.
pause
exit /b 1
