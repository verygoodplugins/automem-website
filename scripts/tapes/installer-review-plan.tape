# AutoMem guided installer: the review plan. Ends at the approval question.
# Run from the repo root: vhs scripts/tapes/installer-review-plan.tape
Output "scripts/tapes/out/_rec_review-plan.gif"
Require node

Set Shell "bash"
Set FontSize 18
Set Width 1200
Set Height 1220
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
Enter
Sleep 800ms
Enter
Sleep 3s
Screenshot "scripts/tapes/out/installer-review-plan.png"
Sleep 500ms
