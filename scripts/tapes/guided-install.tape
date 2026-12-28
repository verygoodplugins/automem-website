# mcp-automem CLI, "Welcome Conversation". The whole guided install, for real, in a new
# container that is thrown away after the take.
# Needs the image from guided-install.Dockerfile, and the stack from docker-start.tape
# running, with AUTOMEM_API_TOKEN=test-token in its .env. Keep that stack throwaway.
# Run from the repo root: vhs scripts/tapes/guided-install.tape
Output "scripts/tapes/out/installer-finish.mp4"
Require docker

Set Shell "bash"
Set FontSize 22
Set Width 1200
Set Height 900
Set Padding 30
Set TypingSpeed 35ms

Hide
Type "exec docker run --rm -it -e AUTOMEM_NO_ANIM=1 --network container:automem-local-automem-1 automem-shots-node"
Enter
# The container's own prompt. Stops here if the container did not start.
Wait+Screen@20s /demo\$/
Type "PS1='$ '; clear"
Enter
Sleep 500ms
Show
Type "npx @verygoodplugins/mcp-automem install --target existing"
Sleep 400ms
Enter
Wait+Screen@30s /AutoMem API URL/
Sleep 1500ms
Type "http://localhost:8001"
Sleep 500ms
Enter
Wait+Screen@10s /API key/
Sleep 1s
Type@3ms "test-token"
Sleep 500ms
Enter
Wait+Screen@20s /connect AutoMem to Codex/
Sleep 1500ms
Enter
Wait+Screen@10s /install the Cursor plugin/
Sleep 1500ms
Enter
Wait+Screen@10s /any other AI tools/
Sleep 1500ms
Enter
Wait+Screen@10s /MCP bridge URL/
Sleep 1500ms
Enter
Wait+Screen@20s /Apply this AutoMem install plan/
Sleep 3s
Type "y"
Sleep 300ms
Enter
Wait+Screen@30s /AutoMem is installed/
Sleep 2s
Screenshot "scripts/tapes/out/installer-finish-still.png"
Sleep 2500ms
Down
Sleep 400ms
Down
Sleep 600ms
Enter
Sleep 3500ms
# Leave the container, or it keeps running after VHS closes.
Hide
Type "exit"
Enter
Sleep 1s
