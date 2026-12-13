#!/bin/sh
# Ensure all browser processes inherit the local-only test policy.
set -eu
set -- -f "$(cd "$(dirname "$0")" && pwd)/webkit.sb" "$GRILL_WEBKIT_BIN" "$@"
if [ -n "$GRILL_PORT" ]; then set -- -D "ENDPOINT=localhost:$GRILL_PORT" "$@"; fi
exec /usr/bin/sandbox-exec "$@"
