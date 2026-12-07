@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title Local AI Image Studio - build installers
where node >nul 2>nul || (echo Node.js 20 or newer is required: https://nodejs.org & pause & exit /b 1)

echo ============================================================
echo  Building Local AI Image Studio  -  output\windows, output\linux, output\macOS
echo ============================================================
call npm install --legacy-peer-deps || (echo npm install failed & pause & exit /b 1)
call npm run build || (echo Web build failed & pause & exit /b 1)

set "CSC_IDENTITY_AUTO_DISCOVERY=false"
set "WIN_OK=FAILED"
set "LIN_OK=FAILED"

echo.
echo [1/3] Windows  (installer + portable exe)  ->  output\windows
if exist output\windows rmdir /s /q output\windows
call npx electron-builder --win --config electron-builder.json --publish never --config.directories.output=output/windows
if not errorlevel 1 set "WIN_OK=OK"

echo.
echo [2/3] Linux  (tar.gz)  ->  output\linux
if exist output\linux rmdir /s /q output\linux
call npx electron-builder --linux tar.gz --config electron-builder.json --publish never --config.directories.output=output/linux
if not errorlevel 1 set "LIN_OK=OK"

echo.
echo [3/3] macOS  ->  output\macOS
if not exist output\macOS mkdir output\macOS
copy /y "tools\HOW-TO-BUILD-MACOS.txt" "output\macOS\HOW-TO-BUILD-MACOS.txt" >nul 2>nul
echo Apple only allows macOS apps to be built on a Mac, so Windows cannot create the .dmg itself.
echo See output\macOS\HOW-TO-BUILD-MACOS.txt  (run build-all.sh on a Mac, or use the included GitHub Actions workflow).

echo.
echo ============================================================
echo  Windows : %WIN_OK%    (output\windows)
echo  Linux   : %LIN_OK%    (output\linux)
echo  macOS   : needs a Mac (output\macOS has the instructions)
echo ============================================================
if exist output start "" "output"
pause
