# AutoMem guided installer, Quick Start: one question for each app it finds, then the list of other apps
# The page uses the top 480 pixels.
# Run from the repo root: vhs scripts/tapes/installer-local-agents.tape
Output "scripts/tapes/out/_rec_local-agents.gif"
Require node

Set Shell "bash"
Set FontSize 18
Set Width 1200
Set Height 560
Set Padding 30
# After the settings: VHS ignores any Set that follows another command.
Env SHOTS_HOME "/tmp/you"
Env SHOTS_CWD "/tmp/you/my-project"

Hide
Type "source scripts/tapes/_preamble.sh"
Enter
Sleep 800ms
Type "export AUTOMEM_NO_ANIM=1; clear"
Enter
Sleep 400ms
Show
Type "npx @verygoodplugins/mcp-automem install"
Enter
Wait+Screen@15s /Where should AutoMem keep your memories/
Sleep 300ms
Enter
Wait+Screen@15s /Local AutoMem server directory/
Sleep 300ms
Enter
Wait+Screen@15s /using Codex/
Enter
Wait+Screen@10s /using Claude Code/
Enter
Wait+Screen@10s /using Grok Build desktop/
Enter
Wait+Screen@10s /any other AI tools/
Type "y"
Enter
Wait+Screen@10s /Which ones/
Sleep 300ms
Space
Sleep 500ms
Screenshot "scripts/tapes/out/installer-local-agents.png"
Sleep 500ms
