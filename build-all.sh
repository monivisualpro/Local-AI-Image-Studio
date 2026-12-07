#!/usr/bin/env bash
# Builds the installers that this computer is able to build into output/windows, output/macOS, output/linux.
#   on a Mac   : macOS (.dmg + .zip, Apple Silicon and Intel) and Linux (.tar.gz)
#   on Linux   : Linux (AppImage + .tar.gz)
# (Windows installers are built by build-windows-exe.bat on Windows; or use the GitHub Actions workflow for all three.)
set -u
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Node.js 20 or newer is required: https://nodejs.org"; exit 1; }
npm install --legacy-peer-deps && npm run build || exit 1
export CSC_IDENTITY_AUTO_DISCOVERY=false
B="npx electron-builder --config electron-builder.json --publish never"
case "$(uname -s)" in
  Darwin)
    rm -rf output/macOS output/linux
    echo "[1/2] macOS -> output/macOS";  $B --mac --config.directories.output=output/macOS  && MAC=OK || MAC=FAILED
    echo "[2/2] Linux -> output/linux";  $B --linux tar.gz --config.directories.output=output/linux && LIN=OK || LIN=FAILED
    echo "Windows: run build-windows-exe.bat on Windows (or the GitHub Actions workflow)."
    echo "macOS: $MAC   Linux: $LIN" ;;
  Linux)
    rm -rf output/linux
    echo "[1/1] Linux -> output/linux";  $B --linux AppImage tar.gz --config.directories.output=output/linux && LIN=OK || LIN=FAILED
    echo "Windows: run build-windows-exe.bat on Windows.  macOS: needs a Mac.  (Or use the GitHub Actions workflow.)"
    echo "Linux: $LIN" ;;
  *) echo "Use build-windows-exe.bat on Windows."; exit 1 ;;
esac
