@echo off
cd /d "%~dp0"
node start-local.cjs
if errorlevel 1 pause
