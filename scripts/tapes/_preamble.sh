# Shared setup for the AutoMem installer screenshot tapes (sourced by each .tape).
# Keeps fragile shell out of the .tape files and makes capture deterministic.
#
# Configure via env before running `vhs`:
#   AUTOMEM_BIN  Required. Path to a mcp-automem build (dist/index.js). The tapes
#               show the npx command but run this, so no npm prompt or older
#               global install ends up in a recording.
#   SHOTS_HOME  Optional. Isolated HOME so agent detection is deterministic and the real
#               user config is never touched (default: /tmp/automem-shots-home).
#   SHOTS_CWD   Optional. Generic project dir so plan paths carry no username/PII
#               (default: /tmp/automem-demo).
#
# No AutoMem server is needed: stub-servers.mjs answers for the two example
# addresses that the tapes type.

SHOTS_HOME="${SHOTS_HOME:-/tmp/automem-shots-home}"
SHOTS_CWD="${SHOTS_CWD:-/tmp/automem-demo}"
STUBS="$PWD/scripts/tapes/stub-servers.mjs"
if [ ! -f "${AUTOMEM_BIN:-}" ]; then
  echo "Set AUTOMEM_BIN to the full path of a mcp-automem dist/index.js"
  exit 1
fi
# The installer reads .env from this folder, and AUTOMEM_YES=1 in it would approve the plan.
if [ -e "$SHOTS_CWD/.env" ]; then
  echo "Remove $SHOTS_CWD/.env or set another SHOTS_CWD"
  exit 1
fi
mkdir -p "$SHOTS_HOME/.codex" "$SHOTS_HOME/.claude" "$SHOTS_HOME/.cursor" "$SHOTS_CWD"
export HOME="$SHOTS_HOME"
export PS1='$ '
# The real shell may hold a server, its key, or AUTOMEM_YES=1, which would approve
# the plan and install for real. Drop every AUTOMEM_ setting except the build.
for name in $(compgen -v AUTOMEM_); do
  [ "$name" = AUTOMEM_BIN ] || unset "$name"
done
# Nothing is written, even if a key press lands on the wrong question. The two
# tapes that show the approval question unset this and pass --target existing.
export AUTOMEM_DRY_RUN=1
# pathToFileURL encodes spaces, which NODE_OPTIONS would split on.
export NODE_OPTIONS="--import=$(node -p 'require("node:url").pathToFileURL(process.argv[1]).href' "$STUBS")"
# Show the canonical public command while running the given build.
npx() { node "$AUTOMEM_BIN" "${@:2}"; }
set +m
cd "$SHOTS_CWD"
clear
