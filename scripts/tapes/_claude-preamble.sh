# Sourced by first-recall.tape. Runs Claude Code with one MCP server and none of your
# settings, plugins, hooks or CLAUDE.md.
#   MCP_JSON  Required. Config with one server named "memory" that points at a
#             throwaway AutoMem server. Never use your own: the tape stores a memory.
#   DEMO_DIR  Required. An empty folder that you already trust in Claude Code.
if [ ! -f "${MCP_JSON:-}" ] || [ ! -d "${DEMO_DIR:-}" ]; then
  echo "Set MCP_JSON and DEMO_DIR, see scripts/tapes/_claude-preamble.sh"
  exit 1
fi
for name in $(compgen -v AUTOMEM_) $(compgen -v CLAUDE); do unset "$name"; done
export CLAUDE_CODE_HIDE_ACCOUNT_INFO=1 IS_DEMO=1 CLAUDE_CODE_DISABLE_AUTO_MEMORY=1
claude() { command claude --model sonnet --setting-sources "" --strict-mcp-config --mcp-config "$MCP_JSON" --allowedTools mcp__memory --permission-mode default "$@"; }
MCP_JSON="$(cd "$(dirname "$MCP_JSON")" && pwd)/$(basename "$MCP_JSON")"
cd "$DEMO_DIR" || exit 1
export PS1='$ '
# first-recall.tape waits for this line.
echo "demo setup ready"
