@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 20 or newer is required: https://nodejs.org & pause & exit /b 1)
if not exist node_modules (call npm install --legacy-peer-deps)
call npm run electron:dev
