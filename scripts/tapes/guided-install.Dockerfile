# A clean machine with Node, mcp-automem, and empty Codex and Cursor folders, so the
# installer finds both. From the repo root:
#   docker build -t automem-shots-node -f scripts/tapes/guided-install.Dockerfile scripts/tapes
# Add --build-arg VERSION=0.21.0 for one release. The clip in the docs shows the text of
# 0.21.0. It was recorded just before that release, from mcp-automem main at b6c908e.
FROM node:24-bookworm-slim
ARG VERSION=latest
RUN mkdir -p /root/.cursor /root/.codex /root/my-project
WORKDIR /root/my-project
RUN npm install -g @verygoodplugins/mcp-automem@${VERSION} >/dev/null
ENV TERM=xterm-256color COLORTERM=truecolor PS1="demo$ "
CMD ["bash", "--norc"]
