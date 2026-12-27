# Installer screenshot tapes (VHS)

These [VHS](https://github.com/charmbracelet/vhs) tapes regenerate the standardized
terminal images of the AutoMem guided installer used in the docs (e.g.
`cli/setup`, `cli/guided-cloud-setup`, `platforms/claude-code`). Re-run them whenever the
installer UI changes so the docs stay current.

## Prerequisites

- `vhs` 2.0.1 or later (`brew install vhs`) and `node`. VHS 0.12.0 with ffmpeg 9
  made no GIF and reported no error.
- No AutoMem server. `stub-servers.mjs` answers for the two example addresses
  that the tapes type, inside the installer process.

## Generate

Run from the repo root. `AUTOMEM_BIN` is required: the full path of a local
mcp-automem build. The image shows the canonical
`npx @verygoodplugins/mcp-automem install` command while running that build:

```bash
mkdir -p scripts/tapes/out
export AUTOMEM_BIN=/path/to/mcp-automem/dist/index.js
for t in scripts/tapes/installer-*.tape; do vhs "$t"; done
```

Raw frames land in `scripts/tapes/out/` (gitignored). Frame, optimize, and place
the final committed PNGs into `public/img/docs/` with the `docs-screenshot-packager`
skill (1200px-wide optimized PNGs; verification gates dimensions, byte size, and a
token/secret scan).

`installer-remote.tape` makes a video. The page shows `installer-remote-still.png`
as its poster and plays the video only when the reader asks. Convert the GIF:

```bash
ffmpeg -i scripts/tapes/out/_rec_remote.gif -vf format=yuv420p -c:v libx264 -crf 24 \
  -preset veryslow -movflags +faststart -an -y public/img/docs/installer-remote.mp4
```

Two images do not come from a tape. `claude-code-auto-update.png` is the
`/plugin` screen of a signed-in Claude Code. `mcp-bridge-sign-in.png` is the
sign-in page of the bridge in `automem/mcp-sse-server`, run locally.

## Safety

- `_preamble.sh` sets `AUTOMEM_DRY_RUN=1` and drops every inherited `AUTOMEM_`
  setting. `installer-review-plan` and `installer-remote` turn dry run off to show
  the approval question, and end there without answering it.
- A capture folder with a `.env` in it is refused, because the installer reads it.
- `_preamble.sh` points `HOME` at an isolated `SHOTS_HOME` (so agent detection is
  deterministic and your real config is untouched) and captures from a generic
  `SHOTS_CWD` so plan paths carry no username/PII.
