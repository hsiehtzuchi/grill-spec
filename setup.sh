#!/bin/zsh
# One-time setup: pinned T3 Code Nightly release, build tools, device identity and frontend build.
# Never installs, opens or switches the T3 app itself.
set -euo pipefail
cd "${0:A:h}"
umask 077
[[ "$(uname -sm)" == "Darwin arm64" ]] || { print -u2 '只支援 Apple Silicon Mac。'; exit 1; }
recent() { "$1" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exitCode=a>24||a==24&&b>=2?0:1' }
service=$(/usr/bin/python3 -IB -c 'import runpy;print(runpy.run_path("tools/launch.py")["NODE"])')
recent node || { print -u2 "終端的 node 是 $(node -v)，需要 24.2 以上。"; exit 1; }
[[ -x $service ]] && recent $service || { print -u2 '服務用 /opt/homebrew/bin 或 /usr/local/bin 裡先找到的 Node，它需要 24.2 以上。nvm 等版本管理器的 Node 不算。'; exit 1; }
mkdir -p .local/bin .local/releases .local/tmp
export TMPDIR="$PWD/.local/tmp"
npm install --prefix .local/bin --no-fund --no-audit --save-exact @electron/asar@4.0.1 es-module-lexer@2.3.2
zip=.local/releases/t3-nightly.zip
release=$(node --input-type=module -e 'console.log((await import("./src/pinned-nightly.mjs")).release)')
if [[ ! -f $zip ]]; then
  curl -fL --proto '=https' -o "$zip.part" "https://github.com/pingdotgg/t3code/releases/download/v$release/T3-Code-$release-arm64.zip"
  mv "$zip.part" "$zip"
fi
if [[ ! -d .local/releases/signed ]]; then
  # Check the pinned SHA-256 before unpacking. nightly.mjs checks it again with the signature.
  node --input-type=module -e 'await (await import("./src/pinned-nightly.mjs")).verify()'
  rm -rf .local/releases/signed.part
  ditto -x -k "$zip" .local/releases/signed.part
  mv .local/releases/signed.part .local/releases/signed
fi
node nightly.mjs
