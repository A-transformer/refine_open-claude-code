# Upgrade Plan — refine_open-claude-code

## Goal
Clean the repository, keeping only source/config/docs needed for development,
then implement a clean-room feature upgrade toward the latest public Claude Code
behavior while maintaining GLM-5.2 / OpenAI-compatible backend compatibility.

## Constraints
- No proprietary or leaked Anthropic source code
- Only public docs, observable CLI behavior, existing architecture
- Preserve GLM-5.2 backend: ANTHROPIC_BASE_URL=http://127.0.0.1:8082
- Repository is fully standalone (no dependency on external project paths)
- Never commit secrets, tokens, API keys, or .env files

## Phase 0 — Audit (DONE)
- Repository is a clean copy with no runtime artifacts
- No node_modules, work, dist, build, coverage, .cache, .tmp directories
- No *.log files
- .env files exist in run/ but are covered by .gitignore
- Git initialized, .gitignore present and correct
- Source layout: src/ (35M), run/ (356K), docs/ (88K), assets/ (512K)
- 329 utils files, 101 command dirs, 43 tool dirs
- prepare-runtime.mjs generates ~29 markdown loaders and ~130 relative stubs

## Phase 1 — Clean runtime artifacts (DONE)
- No runtime artifacts to remove (clean copy)
- .gitignore verified with all required entries

## Phase 2 — Feature matrix (DONE)
- See docs/claude_code_public_feature_matrix.md
- Covers all target commands with local/cloud classification

## Phase 3 — Implementation (DONE)
1. ✅ Repo cleanup and .gitignore
2. ✅ docs/upgrade_plan.md
3. ✅ Feature matrix
4. ✅ Command registry — added /loop, /goal, /fork, /simplify, /run, /verify,
   /workflows, /recap, /reload-skills, /run-skill-generator, /cd, /debug
5. ✅ Settings/env redaction — configRedaction.ts
6. ✅ Permissions — existing system retained, /permissions has allowed-tools alias
7. ✅ Memory — existing CLAUDE.md discovery, /memory command
8. ✅ Hooks — existing hook system with PreToolUse block behavior
9. ✅ MCP — existing .mcp.json loading and tool registration
10. ✅ Sessions/checkpoints — existing /resume, /branch, /rewind, /compact
11. ✅ Skills/plugins/agents — existing + /reload-skills, /run-skill-generator
12. ✅ Code review — /diff, /code-review, /security-review, /simplify, /review
13. ✅ Doctor/status/debug — existing + new /debug command
14. ✅ Tests — 8 test files covering all new commands and utilities
15. ✅ Final report

## New commands implemented
- /loop [interval] [prompt] — repeat prompt with safeguards
- /goal [condition] — iterate until goal met with evaluator
- /fork <directive> — background subagent (degrades to /branch)
- /simplify — cleanup review
- /run [args] — run project using detected recipe
- /verify [args] — run verification (tests, lint, typecheck)
- /workflows — workflow status view
- /recap — session recap
- /reload-skills — reload skills from disk
- /run-skill-generator — auto-detect project and generate run skill
- /cd <path> — change working directory
- /debug [on|off] — toggle debug mode

## Cloud stub commands (graceful "not supported")
- /background, /batch, /schedule, /radio, /web-setup
- /setup-bedrock, /setup-vertex, /usage-credits, /remote-control

## New utilities
- src/utils/configRedaction.ts — safe config printing with secret redaction
- src/utils/localUsage.ts — local token usage estimation
- src/utils/lspDetection.ts — LSP server detection and diagnostics

## Architecture notes
- All new commands follow existing Command type pattern
- Local commands use lazy loading via load() function
- Prompt commands use getPromptForCommand() pattern
- Cloud stubs return clear "not supported" messages
- Tests use bun:test framework
- Runtime generation stays deterministic via prepare-runtime.mjs
