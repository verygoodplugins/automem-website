# AutoMem guided installer: InstaPods, Railway or your own server
# Run from the repo root: vhs scripts/tapes/installer-cloud-provider.tape
Output "scripts/tapes/out/_rec_cloud-provider.gif"
Require node

Set Shell "bash"
Set FontSize 18
Set Width 1200
Set Height 380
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
Enter
Sleep 1500ms
Screenshot "scripts/tapes/out/installer-cloud-provider.png"
Sleep 500ms
