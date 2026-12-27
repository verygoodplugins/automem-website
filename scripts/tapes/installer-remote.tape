# AutoMem guided installer: Claude Code over an MCP bridge. Ends at the approval question.
# Run from the repo root: vhs scripts/tapes/installer-remote.tape
Output "scripts/tapes/out/_rec_remote.gif"
Require node

Set Shell "bash"
Set FontSize 18
Set Width 1200
# Tall enough that the video controls do not cover the last line.
Set Height 740
Set Padding 30
Set TypingSpeed 35ms

Hide
Type "source scripts/tapes/_preamble.sh"
Enter
Sleep 800ms
Type "export AUTOMEM_NO_ANIM=1; unset AUTOMEM_DRY_RUN; clear"
Enter
Sleep 400ms
Show
Type "npx @verygoodplugins/mcp-automem install --target existing --clients claude-code --mcp-url https://your-mcp-bridge.up.railway.app/mcp"
Sleep 600ms
Enter
Sleep 4s
Screenshot "scripts/tapes/out/installer-remote-still.png"
Sleep 500ms
Sleep 3s
