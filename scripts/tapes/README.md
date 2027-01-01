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

## App and browser screenshots

Use an empty window and capture just the controls in the table. On macOS, Computer Use can launch the app, read the accessibility tree and capture a window. For a web form, use a temporary tab in a signed-in browser. In Safari, if a menu ignores clicks, focus it with Option-Tab and open it with Down Arrow. Close unsaved dialogs and verify that any existing connection is unchanged.

| Capture in `public/img/docs/` | Where to capture it |
| --- | --- |
| `grok-build-marketplace.png`, `grok-build-remote.png` | Grok Build desktop (the app bundle may still be Cursor) → Settings → Customize → Browse Marketplace. Capture both AutoMem entries, then the remote plugin’s Configure dialog. Check the field labels against the released manifest because the app can cache older labels. |
| `grok-bot-connected.png` | Only the AutoMem card after sign-in. Exclude the chat, bot names and sidebar. Leave working accounts connected. |
| `claude-connector.png` | Open the Claude connector link from the web guide with an example host. Capture the first step before continuing. |
| `chatgpt-add-mcp.png`, `chatgpt-oauth.png` | ChatGPT → Plugins → Add. Capture the menu and the Server URL and Authentication controls in Add custom MCP server. Cancel without creating anything. |
| `bridge-oauth-access.png` | Run the released bridge locally following the registration and authorization example in `mcp-sse-server/test/oauth.test.js`. Use a disposable client named Example Assistant with callback `https://app.example.com/callback`. Capture the empty form before consent. |
| `claude-code-auto-update.png`, `mcp-bridge-sign-in.png` | Claude Code’s `/plugin` marketplace screen and the bridge sign-in page for Claude Code. |
| `graph-viewer-connect.png` | Run the Graph Viewer locally at twice the pixel density. |

Use `https://memory.example.com/mcp` for editable examples and leave tokens empty. Keep raw captures outside the repo. Review every crop at reading size for identifiers, keys, private domains and clipped controls. Package the crops as optimized PNGs, preserve their aspect ratio, and provide alt text and usable written steps alongside them.

## Safety

- `_preamble.sh` sets `AUTOMEM_DRY_RUN=1` and drops every inherited `AUTOMEM_`
  setting. `installer-review-plan`, `installer-local-plan` and `installer-remote` turn
  dry run off to show the approval question, and end there without answering it. It
  defaults to No. `installer-local-plan` needs Docker running.
- A capture folder with a `.env` in it is refused, because the installer reads it.
- `_preamble.sh` points `HOME` at an isolated `SHOTS_HOME` (so agent detection is
  deterministic and your real config is untouched) and captures from a generic
  `SHOTS_CWD` so plan paths carry no username/PII.
