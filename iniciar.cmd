@echo off
cd /d "%~dp0"
start "" http://localhost:8795
node --no-warnings servidor.mjs
pause
