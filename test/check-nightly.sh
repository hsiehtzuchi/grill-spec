#!/bin/zsh
set -euo pipefail
cd "${0:A:h:h}"
umask 077
export TMPDIR="$PWD/.local/tmp"
export XDG_CACHE_HOME="$PWD/.local/cache"
mkdir -p "$TMPDIR" "$XDG_CACHE_HOME"
unset DEBUG PWDEBUG
/usr/bin/python3 -IB test/test_launch.py --live
node --test test/*.test.mjs test/quality/*.test.mjs
node nightly.mjs
node test/device-browser.mjs
node test/webkit.mjs
node test/integration.mjs
node test/integration.mjs --switch
git diff --check
git diff --cached --check
