# Shared setup for the AutoMem installer screenshot tapes (sourced by each .tape).
# Keeps fragile shell out of the .tape files and makes capture deterministic.
#
# Configure via env before running `vhs` (all optional):
#   AUTOMEM_BIN  Path to a mcp-automem build (dist/index.js) to run instead of
#               the published npx package. Keeps capture offline.
#   SHOTS_HOME  Isolated HOME so agent detection is deterministic and the real
#               user config is never touched (default: /tmp/automem-shots-home).
#   SHOTS_CWD   Generic project dir so plan paths carry no username/PII
#               (default: /tmp/automem-demo).
#
# No AutoMem server is needed: stub-servers.mjs answers for the two example
# addresses that the tapes type.

SHOTS_HOME="${SHOTS_HOME:-/tmp/automem-shots-home}"
SHOTS_CWD="${SHOTS_CWD:-/tmp/automem-demo}"
STUBS="$PWD/scripts/tapes/stub-servers.mjs"
mkdir -p "$SHOTS_HOME/.codex" "$SHOTS_HOME/.claude" "$SHOTS_HOME/.cursor" "$SHOTS_CWD"
export HOME="$SHOTS_HOME"
export PS1='$ '
# The real shell may hold a server and its key. Neither belongs in a recording.
unset AUTOMEM_API_URL AUTOMEM_ENDPOINT AUTOMEM_API_KEY AUTOMEM_API_TOKEN AUTOMEM_MCP_URL AUTOMEM_MCP_TOKEN
# Every tape ends at a question, before the installer writes anything. A tape
# that goes further must export AUTOMEM_DRY_RUN=1 first.
export NODE_OPTIONS="--import=file://$STUBS"
# Show the canonical public command while running a given build, when provided.
if [ -n "${AUTOMEM_BIN:-}" ]; then
  npx() { node "$AUTOMEM_BIN" "${@:2}"; }
fi
set +m
cd "$SHOTS_CWD"
clear
