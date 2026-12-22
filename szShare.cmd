@echo off
setlocal
cd /d "%~dp0"
if exist "node_modules\electron\dist\electron.exe" if exist "node_modules\velopack\package.json" (
  "node_modules\electron\dist\electron.exe" .
  if errorlevel 1 goto failed
  exit /b 0
)
where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 24 with npm and try again.
  pause
  exit /b 1
)
if not exist "node_modules\.bin\electron.cmd" goto install
if exist "node_modules\velopack\package.json" goto launch
:install
  call npm.cmd install --include=dev --no-audit --no-fund
  if errorlevel 1 goto failed
:launch
call npm.cmd start
if errorlevel 1 goto failed
exit /b 0

:failed
echo Could not start szShare. Check the error above.
pause
exit /b 1
