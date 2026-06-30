#!/usr/bin/env bash
set -euo pipefail

# ---------------------------------------------------------------------------
# run.sh — Generic launcher for Open Claude Code
#
# Usage:
#   ./run.sh                    # run against current directory
#   ./run.sh /path/to/project   # run against a specific project
#
# Env:
#   OPEN_CLAUDE_ENV_FILE=run/.env.deepseek ./run.sh
# ---------------------------------------------------------------------------

export BUN_INSTALL="${BUN_INSTALL:-$HOME/.bun}"
export PATH="$BUN_INSTALL/bin:$PATH"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_DIR="$REPO_ROOT/run"

TARGET_DIR="$(realpath "${1:-$(pwd)}")"

if [ ! -d "$TARGET_DIR" ]; then
  echo "[open-claude-code] Error: Target directory does not exist: $TARGET_DIR"
  exit 1
fi

if [ ! -d "$RUN_DIR" ]; then
  echo "[open-claude-code] Error: Runtime directory does not exist: $RUN_DIR"
  exit 1
fi

ENV_FILE="${OPEN_CLAUDE_ENV_FILE:-}"

if [ -z "$ENV_FILE" ]; then
  if [ -f "$RUN_DIR/.env" ]; then
    ENV_FILE="$RUN_DIR/.env"
  elif [ -f "$RUN_DIR/.env.local" ]; then
    ENV_FILE="$RUN_DIR/.env.local"
  elif [ -f "$RUN_DIR/.env.glm52" ]; then
    ENV_FILE="$RUN_DIR/.env.glm52"
  else
    echo "[open-claude-code] Error: No environment file found."
    echo "[open-claude-code] Please create one:"
    echo "  cp $RUN_DIR/.env.example $RUN_DIR/.env"
    echo "  # Then edit ANTHROPIC_BASE_URL, ANTHROPIC_MODEL, ANTHROPIC_AUTH_TOKEN"
    exit 1
  fi
fi

if [ ! -f "$ENV_FILE" ]; then
  echo "[open-claude-code] Error: Missing environment file: $ENV_FILE"
  exit 1
fi

set -a
# shellcheck source=/dev/null
source "$ENV_FILE"
set +a

PROVIDER_NAME="${OPEN_CLAUDE_PROVIDER:-${ANTHROPIC_MODEL:-unknown}}"

echo "[open-claude-code] Using provider: $PROVIDER_NAME"
echo "[open-claude-code] Runtime dir: $RUN_DIR"
echo "[open-claude-code] Env file: $ENV_FILE"
echo "[open-claude-code] ANTHROPIC_BASE_URL=${ANTHROPIC_BASE_URL:-}"
echo "[open-claude-code] ANTHROPIC_MODEL=${ANTHROPIC_MODEL:-}"
echo "[open-claude-code] ANTHROPIC_AUTH_TOKEN=${ANTHROPIC_AUTH_TOKEN:+exists}"
echo "[open-claude-code] Target project: $TARGET_DIR"

cd "$RUN_DIR"
node ./scripts/prepare-runtime.mjs

cd "$TARGET_DIR"
bun "$RUN_DIR/work/src/dev-entry.ts"
