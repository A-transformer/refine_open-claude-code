# Runtime Cleanup Report

## Phase 1 — Clean runtime artifacts

### Initial state
- Repository was a clean copy with no runtime artifacts
- No node_modules, work, dist, build, coverage, .cache, .tmp directories present
- No *.log files found
- .env files in run/ (.env.glm52, .env.deepseek) covered by .gitignore

### Lockfile policy
- run/bun.lock was missing after the previous round deleted it
- run/bun.lock has been regenerated via `cd run && bun install`
- run/bun.lock is kept as reproducible lock metadata — it is NOT gitignored
- run/node_modules is generated and IS gitignored
- The .gitignore does NOT exclude bun.lock

### Actions taken
1. Initialized git repository (previous round)
2. Verified .gitignore contains all required entries:
   - run/node_modules/, run/work/, run/.cache/, run/.tmp/, run/tmp/, run/dist/, run/build/
   - node_modules/, .cache/, .tmp/, tmp/, dist/, build/, coverage/
   - *.log, .env, .env.*, !.env.example, *.key, *.pem
3. Regenerated run/bun.lock via `cd run && bun install`
4. Removed run/node_modules (generated, gitignored)
5. Verified no runtime artifacts remain

### Final state
- Repository size: 36M
- Source: 35M (src/)
- Run config: 308K (run/ — scripts, shims, overlay, package.json, tsconfig.json, bun.lock, env files)
- Docs: 120K (docs/)
- Tests: 60K (tests/)
- Assets: 512K (assets/)
- .claude: 12K
- .git: 116K

### Files NOT removed (source-like, not generated)
- run/scripts/prepare-runtime.mjs — source script
- run/shims/ — source shim packages for local development
- run/overlay/src/dev-entry.ts — source dev entrypoint
- run/package.json — package metadata
- run/tsconfig.json — TypeScript config
- run/bun.lock — reproducible lock metadata (regenerated and kept)
- run/.env.glm52, run/.env.deepseek — env templates (gitignored, never committed)

### Secrets found
- run/.env.glm52 contains ANTHROPIC_AUTH_TOKEN (gitignored, never committed)
- run/.env.deepseek contains ANTHROPIC_AUTH_TOKEN (gitignored, never committed)
- No secrets in source code
- No secrets in test files
- Config redaction utility (src/utils/configRedaction.ts) ensures secrets are never printed
- Local status utility (src/utils/localStatus.ts) redacts auth tokens in display
