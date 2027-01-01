# AutoMem guided installer, Quick Start: the plan for this computer. Ends at the approval
# question, which defaults to No. Docker must be running, or the installer asks to start it.
# The page uses 740 pixels from 160 down, without the command and its flags.
# Run from the repo root: vhs scripts/tapes/installer-local-plan.tape
Output "scripts/tapes/out/_rec_local-plan.gif"
Require node
Require docker

Set Shell "bash"
Set FontSize 18
Set Width 1200
Set Height 1160
Set Padding 30
# After the settings: VHS ignores any Set that follows another command.
# The real path of /tmp, so the plan can shorten it to ~.
Env SHOTS_HOME "/private/tmp/you"
Env SHOTS_CWD "/private/tmp/you/my-project"

Hide
Type "source scripts/tapes/_preamble.sh"
Enter
Sleep 800ms
Type "export AUTOMEM_NO_ANIM=1; unset AUTOMEM_DRY_RUN; clear"
Enter
Sleep 400ms
Show
Type "npx @verygoodplugins/mcp-automem install --target local --clients claude-code"
Enter
Wait+Screen@15s /Local AutoMem server directory/
Sleep 300ms
Enter
Wait+Screen@25s /Apply this AutoMem install plan/
Sleep 500ms
Screenshot "scripts/tapes/out/installer-local-plan.png"
Sleep 500ms
