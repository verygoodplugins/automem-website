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

`docker-start.tape` and `first-recall.tape` also make videos. They need no
`AUTOMEM_BIN`, but they do need a real server: a throwaway stack from
`public/downloads/compose.yaml`. The top of each file says what to set. Encode
the MP4s in `scripts/tapes/out/` like this:

```bash
ffmpeg -i scripts/tapes/out/docker-start.mp4 -vf format=yuv420p -c:v libx264 -crf 26 \
  -preset slow -movflags +faststart -an -y public/img/docs/docker-start.mp4
```

For `first-recall.mp4`, put this before `format=yuv420p,` in `-vf`. It covers the two
header lines with the model, plan and folder, and trims the empty bottom:
`drawbox=x=192:y=98:w=1008:h=56:color=0x171717:t=fill,crop=1200:740:0:0`. Do the same
to the still. Then look through the frames before you commit them.

`guided-install.tape` makes `installer-finish.mp4` and its still. It installs for real,
inside a container that is thrown away, against the same throwaway stack. Build the
container first with `guided-install.Dockerfile`. Use this `-vf` for the clip, and do the
same to the still, so the video controls do not cover the last line:
`crop=1200:890:0:0,pad=1200:960:0:0:0x171717,format=yuv420p`.

Three images do not come from a tape. `claude-code-auto-update.png` is the
`/plugin` screen of a signed-in Claude Code. `mcp-bridge-sign-in.png` is the
sign-in page of the bridge in `automem/mcp-sse-server`, run locally. `graph-viewer-connect.png`
is the connect form of the Graph Viewer, run locally at twice the pixel density.

## Safety

- `_preamble.sh` sets `AUTOMEM_DRY_RUN=1` and drops every inherited `AUTOMEM_`
  setting. `installer-review-plan` and `installer-remote` turn dry run off to show
  the approval question, and end there without answering it.
- A capture folder with a `.env` in it is refused, because the installer reads it.
- `_preamble.sh` points `HOME` at an isolated `SHOTS_HOME` (so agent detection is
  deterministic and your real config is untouched) and captures from a generic
  `SHOTS_CWD` so plan paths carry no username/PII.
