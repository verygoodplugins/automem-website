# Quick Start, "Try it end to end". Real Claude Code against a throwaway AutoMem server.
# Needs MCP_JSON and DEMO_DIR, see _claude-preamble.sh. Watch it run: if Claude Code
# opens a dialog, the next keys go into that dialog.
# Run from the repo root: vhs scripts/tapes/first-recall.tape
Output "scripts/tapes/out/first-recall.mp4"
Require tmux
Require claude

Set Shell "bash"
Set FontSize 22
Set Width 1200
Set Height 860
Set Padding 30
Set TypingSpeed 30ms

Hide
# tmux redraws the screen itself. Without it VHS 2.0.1 shows Claude Code's
# horizontal rules as rows of letters.
Type "tmux -u -L docs-shots -f /dev/null new 'bash --norc'"
Enter
Sleep 1s
Type "tmux -L docs-shots set -g status off; tmux -L docs-shots set -g focus-events on; source scripts/tapes/_claude-preamble.sh"
Enter
# Stop here if the setup failed. Otherwise the next keys would go to your own shell
# and start Claude Code with your own settings and AutoMem.
Wait+Screen@10s /demo setup ready/
Type "clear"
Enter
Sleep 400ms
Type "claude"
Enter
Wait+Screen@20s /shortcuts/
Sleep 2s
Show
Sleep 500ms
Type "Use AutoMem to remember that my demo workspace is called Lantern."
Sleep 400ms
Enter
Wait+Screen@60s /done \d+:\d+/
Sleep 1s
Sleep 1500ms
# Expand the collapsed "Called memory" line to show the store_memory call.
Ctrl+O
Sleep 3500ms
Ctrl+O
Sleep 1500ms
Type "/exit"
Sleep 300ms
Enter
Wait+Line@10s /\$ ?$/
Sleep 1s
Type "clear"
Enter
Sleep 400ms
Type "claude"
Enter
Wait+Screen@20s /shortcuts/
Sleep 1500ms
Type "Use AutoMem to look up the name of my demo workspace."
Sleep 400ms
Enter
Wait+Screen@60s /done \d+:\d+/
Sleep 1s
Screenshot "scripts/tapes/out/first-recall-still.png"
Sleep 4s
