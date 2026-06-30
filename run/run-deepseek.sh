#!/usr/bin/env bash
set -euo pipefail

# ---------------------------------------------------------------------------
# run-deepseek.sh — Standalone launcher for Open Claude Code + DeepSeek
#
# This script is self-contained: it resolves all paths relative to its own
# location and does NOT depend on any external repository.
#
# Usage:
#   ./run-deepseek.sh                    # run against the current directory
#   ./run-deepseek.sh /path/to/project   # run against a specific project
# ---------------------------------------------------------------------------

# --- Initialize Bun --------------------------------------------------------
export BUN_INSTALL="${BUN_INSTALL:-$HOME/.bun}"
export PATH="$BUN_INSTALL/bin:$PATH"

# --- Resolve repository root from script location --------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_DIR="$SCRIPT_DIR"

TARGET_DIR="$(realpath "${1:-$(pwd)}")"

if [ ! -d "$TARGET_DIR" ]; then
  echo "[open-claude-code] Error: Target directory does not exist: $TARGET_DIR"
  exit 1
fi

# --- Require env file ------------------------------------------------------
ENV_FILE="$RUN_DIR/.env.deepseek"

if [ ! -f "$ENV_FILE" ]; then
  echo "[open-claude-code] Error: Missing environment file: $ENV_FILE"
  echo "[open-claude-code] Please create it with the required DeepSeek configuration."
  exit 1
fi

# --- Load environment (do not print real secrets) --------------------------
set -a
# shellcheck source=/dev/null
source "$ENV_FILE"
set +a

echo "[open-claude-code] Using provider: DeepSeek"
echo "[open-claude-code] ANTHROPIC_BASE_URL=${ANTHROPIC_BASE_URL:-}"
echo "[open-claude-code] ANTHROPIC_MODEL=${ANTHROPIC_MODEL:-}"
echo "[open-claude-code] ANTHROPIC_AUTH_TOKEN=${ANTHROPIC_AUTH_TOKEN:+exists}"
echo "[open-claude-code] Target project: $TARGET_DIR"

# --- Prepare runtime workspace ---------------------------------------------
cd "$RUN_DIR"
node ./scripts/prepare-runtime.mjs

# --- Launch Claude Code in the target project directory --------------------
cd "$TARGET_DIR"
bun "$RUN_DIR/work/src/dev-entry.ts"
