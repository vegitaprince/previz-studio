@echo off
cd /d "%~dp0"
if not exist node_modules\three call npm install --no-audit --no-fund
start "" http://localhost:5180
node server.js
pause
