# AutoMem guided installer: where should AutoMem keep your memories?
# Run from the repo root: vhs scripts/tapes/installer-target-select.tape
Output "scripts/tapes/out/_rec_target-select.gif"
Require node

Set Shell "bash"
Set FontSize 18
Set Width 1200
Set Height 640
Set Padding 30

Hide
Type "source scripts/tapes/_preamble.sh"
Enter
Sleep 800ms
Show
Type "npx @verygoodplugins/mcp-automem install"
Enter
Sleep 7s
Screenshot "scripts/tapes/out/installer-target-select.png"
Sleep 500ms
