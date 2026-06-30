# Standalone Setup Guide — Open Claude Code + GLM-5.2

This guide explains how to clone and run this project from scratch on any
machine. The repository is **fully self-contained** and does **not** depend
on `/home/liang/new_data/open-claude-code` or any other external project path.

## Prerequisites

### 1. Install Bun

Bun is the JavaScript runtime used to launch the Claude Code CLI.

```bash
# macOS / Linux
curl -fsSL https://bun.sh/install | bash

# Follow the instructions to add Bun to your PATH, or:
export BUN_INSTALL="${BUN_INSTALL:-$HOME/.bun}"
export PATH="$BUN_INSTALL/bin:$PATH"
```

Verify:
```bash
bun --version
```

### 2. Install Node.js (for runtime preparation)

Node.js is required to run `scripts/prepare-runtime.mjs`. Any recent LTS
version (18+) should work.

```bash
node --version
```

### 3. Have a GLM-5.2 Compatible Proxy Running

This project expects an Anthropic-compatible proxy or backend at
`ANTHROPIC_BASE_URL`. The proxy must accept Anthropic Messages API
(`/v1/messages`) requests and translate them to your GLM-5.2 model backend.

Common options include SGLang, LiteLLM, or a custom proxy.

## Setup Steps

### Step 1: Clone the Repository

```bash
git clone <repo-url> open-claude-code
cd open-claude-code
```

### Step 2: Install Runtime Dependencies

```bash
cd run
bun install
cd ..
```

This installs all JavaScript dependencies into `run/node_modules/`
(gitignored, generated locally).

### Step 3: Configure Environment

```bash
cp run/.env.glm52.example run/.env.glm52
```

Edit `run/.env.glm52` and set the following:

| Variable | Description | Example |
|---|---|---|
| `ANTHROPIC_BASE_URL` | URL of your Anthropic-compatible proxy | `http://127.0.0.1:8082` |
| `ANTHROPIC_MODEL` | Model name sent in API requests | `GLM-5.2` |
| `ANTHROPIC_AUTH_TOKEN` | Bearer token for your proxy | `replace-me` |
| `ANTHROPIC_DEFAULT_OPUS_MODEL` | Map opus tier to your model | `GLM-5.2` |
| `ANTHROPIC_DEFAULT_SONNET_MODEL` | Map sonnet tier to your model | `GLM-5.2` |
| `ANTHROPIC_DEFAULT_HAIKU_MODEL` | Map haiku tier to your model | `GLM-5.2` |

> **Important:** Never commit `run/.env.glm52` — it contains real secrets.
> The file is gitignored. Only `run/.env.glm52.example` is tracked.

### Step 4: Run

Run against the current directory:
```bash
./run-glm52.sh
```

Run against a specific project:
```bash
./run-glm52.sh /path/to/target/project
```

## What Happens at Startup

1. The script resolves `REPO_ROOT` from its own location (portable, no
   hardcoded paths).
2. It loads environment variables from `run/.env.glm52`.
3. It runs `node ./scripts/prepare-runtime.mjs` to generate the runtime
   workspace at `run/work/src/` from the `src/` source tree.
4. It launches `bun run/work/src/dev-entry.ts` in the target project
   directory.

## No External Dependencies

This repository previously had a fallback that read `.env.glm52` from
`/home/liang/new_data/open-claude-code/run`. **That dependency has been
completely removed.** The project is now fully portable and self-contained.

## Troubleshooting

### "Missing environment file" error

```
[open-claude-code] Error: Missing environment file: .../run/.env.glm52
[open-claude-code] Please copy the example file and edit it:
  cp .../run/.env.glm52.example .../run/.env.glm52
```

Solution: Copy the example file and edit it:
```bash
cp run/.env.glm52.example run/.env.glm52
# Edit run/.env.glm52 with your real configuration
```

### Bun not found

Ensure Bun is installed and on your PATH:
```bash
export BUN_INSTALL="${BUN_INSTALL:-$HOME/.bun}"
export PATH="$BUN_INSTALL/bin:$PATH"
bun --version
```

### prepare-runtime.mjs fails

Ensure Node.js is installed:
```bash
node --version
```

Then try running it manually:
```bash
cd run
node ./scripts/prepare-runtime.mjs
```

### Connection errors to ANTHROPIC_BASE_URL

Verify your proxy is running and accessible:
```bash
curl -s "$ANTHROPIC_BASE_URL/v1/messages" -H "Content-Type: application/json" -d '{}'
```
