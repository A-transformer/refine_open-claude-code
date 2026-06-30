#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# check-standalone.sh — Lightweight validation that the repository is
# self-contained and has no lingering dependencies on the old project path.
#
# Run:  ./scripts/check-standalone.sh
# ---------------------------------------------------------------------------
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

errors=0
warnings=0

ok()   { echo "  ✓ $1"; }
fail() { echo "  ✗ $1"; errors=$((errors + 1)); }
warn() { echo "  ⚠ $1"; warnings=$((warnings + 1)); }

echo "=== Standalone Repository Validation ==="
echo "Repo root: $REPO_ROOT"
echo ""

# --- 1. No old absolute path references in runtime/script files ------------
echo "[1] Checking for old absolute path references in runtime files..."
old_paths=$(grep -R "/home/liang/new_data/open-claude-code" "$REPO_ROOT" \
  --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=work \
  --exclude="check-standalone.sh" \
  -l 2>/dev/null | grep -v "scripts/check-standalone.sh" || true)
# Allow references in docs that describe the fix (historical context)
runtime_refs=""
for f in $old_paths; do
  case "$f" in
    */docs/*) ;;  # documentation may reference old path in historical context
    *) runtime_refs="$runtime_refs $f" ;;
  esac
done
if [ -z "$runtime_refs" ]; then
  ok "No runtime references to /home/liang/new_data/open-claude-code"
else
  fail "Runtime files still reference /home/liang/new_data/open-claude-code:"
  echo "$runtime_refs" | tr ' ' '\n' | sed '/^$/d' | sed 's/^/      /'
fi

# --- 2. No OLD_ENV_DIR references in runtime/script files ------------------
echo "[2] Checking for OLD_ENV_DIR references..."
old_env_refs=$(grep -R "OLD_ENV_DIR" "$REPO_ROOT" \
  --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=work \
  --exclude="check-standalone.sh" \
  -l 2>/dev/null | grep -v "scripts/check-standalone.sh" || true)
if [ -z "$old_env_refs" ]; then
  ok "No OLD_ENV_DIR references"
else
  fail "Files still reference OLD_ENV_DIR:"
  echo "$old_env_refs" | sed 's/^/      /'
fi

# --- 3. run-glm52.sh is executable -----------------------------------------
echo "[3] Checking run-glm52.sh..."
if [ -f "$REPO_ROOT/run-glm52.sh" ]; then
  if [ -x "$REPO_ROOT/run-glm52.sh" ]; then
    ok "run-glm52.sh is executable"
  else
    fail "run-glm52.sh exists but is not executable"
    echo "      Fix: chmod +x run-glm52.sh"
  fi
else
  fail "run-glm52.sh not found"
fi

# --- 4. run-glm52.sh passes syntax check -----------------------------------
echo "[4] Syntax checking run-glm52.sh..."
if bash -n "$REPO_ROOT/run-glm52.sh" 2>/dev/null; then
  ok "run-glm52.sh passes bash -n"
else
  fail "run-glm52.sh has syntax errors"
fi

# --- 5. run/.env.glm52.example exists --------------------------------------
echo "[5] Checking env example file..."
if [ -f "$REPO_ROOT/run/.env.glm52.example" ]; then
  ok "run/.env.glm52.example exists"
  # Check it doesn't contain real secrets
  if grep -q "replace-me" "$REPO_ROOT/run/.env.glm52.example"; then
    ok "run/.env.glm52.example uses placeholder token"
  else
    warn "run/.env.glm52.example may contain non-placeholder token"
  fi
else
  fail "run/.env.glm52.example not found"
fi

# --- 6. run/.env.glm52 is gitignored ---------------------------------------
echo "[6] Checking gitignore for run/.env.glm52..."
if git -C "$REPO_ROOT" check-ignore run/.env.glm52 >/dev/null 2>&1; then
  ok "run/.env.glm52 is gitignored"
else
  fail "run/.env.glm52 is NOT gitignored — secrets could be committed!"
fi

# --- 7. No real tokens in tracked files ------------------------------------
echo "[7] Checking for real API tokens in tracked files..."
# Look for sk- followed by 10+ alphanumeric chars in tracked files
real_tokens=$(git -C "$REPO_ROOT" grep -h "sk-[A-Za-z0-9_-]\{10,\}" 2>/dev/null || true)
if [ -z "$real_tokens" ]; then
  ok "No real API tokens found in tracked files"
else
  fail "Real API tokens found in tracked files!"
  echo "$real_tokens" | sed 's/^/      /'
fi

# --- 8. Required runtime files exist ---------------------------------------
echo "[8] Checking required runtime files..."
required_files=(
  "run/scripts/prepare-runtime.mjs"
  "run/overlay/src/dev-entry.ts"
  "run/package.json"
  "run/tsconfig.json"
)
for f in "${required_files[@]}"; do
  if [ -f "$REPO_ROOT/$f" ]; then
    ok "$f exists"
  else
    fail "$f not found"
  fi
done

# --- 9. .gitignore covers .env patterns ------------------------------------
echo "[9] Checking .gitignore patterns..."
if grep -q "^\.env" "$REPO_ROOT/.gitignore" && \
   grep -q "^\.env\.\*" "$REPO_ROOT/.gitignore"; then
  ok ".gitignore covers .env and .env.*"
else
  fail ".gitignore missing .env / .env.* patterns"
fi

if grep -q "run/.env.glm52.example" "$REPO_ROOT/.gitignore"; then
  ok ".gitignore allows run/.env.glm52.example"
else
  # Check if the !*.env.example pattern covers it
  if grep -q "!\*\.env\.example" "$REPO_ROOT/.gitignore"; then
    ok ".gitignore allows *.env.example files"
  else
    fail ".gitignore does not allow run/.env.glm52.example"
  fi
fi

# --- Summary ---------------------------------------------------------------
echo ""
echo "=== Summary ==="
echo "  Errors:   $errors"
echo "  Warnings: $warnings"
if [ "$errors" -gt 0 ]; then
  echo "  RESULT: FAIL"
  exit 1
else
  echo "  RESULT: PASS"
  exit 0
fi
