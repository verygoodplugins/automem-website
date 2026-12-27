# AutoMem guided installer: one question for each AI tool it finds
# Run from the repo root: vhs scripts/tapes/installer-agent-select.tape
Output "scripts/tapes/out/_rec_agent-select.gif"
Require node

Set Shell "bash"
Set FontSize 18
Set Width 1200
Set Height 400
Set Padding 30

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
Sleep 3s
Down
Sleep 300ms
Down
Sleep 300ms
Enter
Sleep 1s
Type "https://your-automem.up.railway.app"
Enter
Sleep 1s
Type "example-token"
Enter
Sleep 2s
Enter
Sleep 800ms
Enter
Sleep 800ms
Enter
Sleep 800ms
Screenshot "scripts/tapes/out/installer-agent-select.png"
Sleep 500ms
