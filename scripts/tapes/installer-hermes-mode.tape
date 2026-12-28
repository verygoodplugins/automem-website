# AutoMem guided installer: the Hermes mode question. Nothing is installed.
# Run from the repo root: vhs scripts/tapes/installer-hermes-mode.tape
Output "scripts/tapes/out/_rec_hermes-mode.gif"
Require node

Set Shell "bash"
Set FontSize 20
Set Width 1200
Set Height 370
Set Padding 30

Hide
Type "source scripts/tapes/_preamble.sh"
Enter
Sleep 800ms
Type "export AUTOMEM_NO_ANIM=1; clear"
Enter
Sleep 400ms
Show
Type "npx @verygoodplugins/mcp-automem install --target existing --clients hermes --mcp-url https://your-mcp-bridge.up.railway.app/mcp"
Enter
Wait+Screen@30s /integrate with Hermes/
Sleep 1s
Screenshot "scripts/tapes/out/installer-hermes-mode.png"
Sleep 500ms
