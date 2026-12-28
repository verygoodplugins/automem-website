# Docker & Local Dev, "Start and connect". A real run of public/downloads/compose.yaml.
# The images are already pulled. Nothing else is staged or sped up.
# STACK = a folder named automem-local with compose.yaml and an .env with random tokens,
# and no running stack or old volumes. Nothing else may use port 8001.
# Run from the repo root: vhs scripts/tapes/docker-start.tape
Output "scripts/tapes/out/docker-start.mp4"
Require docker

Set Shell "bash"
Set FontSize 22
Set Width 1200
# Tall enough that the video controls do not cover the last line.
Set Height 740
Set Padding 30
Set TypingSpeed 40ms

Hide
Type `cd "$STACK" && [ "$(basename "$PWD")" = automem-local ] && [ -f compose.yaml ] && [ -f .env ] && export PS1='$ ' && echo stack-$((1+1))`
Enter
# Stop here if STACK is wrong, so Compose never starts another project.
Wait+Screen@5s /stack-2/
Type "clear"
Enter
Sleep 500ms
Show
Type "docker compose up -d"
Sleep 400ms
Enter
Wait+Screen@90s /automem-1 +Started/
Sleep 2s
Type "curl http://localhost:8001/health"
Sleep 400ms
Enter
# If the second check still comes too early, the tape times out. Make this longer.
Sleep 12s
Type "curl http://localhost:8001/health"
Enter
Wait+Screen@60s /healthy/
Sleep 1s
Screenshot "scripts/tapes/out/docker-start-still.png"
Sleep 3s
