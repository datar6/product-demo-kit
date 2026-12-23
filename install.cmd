@echo off
rem Double-click to install or check everything the kit needs (Windows).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
pause
