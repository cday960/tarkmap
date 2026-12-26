@echo off
rem Runs the tests, then builds the installer and the portable version into dist\
cd /d "%~dp0"
call npm install
if errorlevel 1 goto failed
call npm run dist
if errorlevel 1 goto failed
explorer dist
exit /b 0
:failed
echo.
echo The build failed. The reason is above.
pause
exit /b 1
