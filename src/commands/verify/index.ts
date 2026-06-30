import type { ContentBlockParam } from '@anthropic-ai/sdk/resources/index.mjs'
import type { Command } from '../../commands.js'

const VERIFY_PROMPT = (args: string) => `
You are a verification agent. Verify the project by running its test suite and checks.

1. Check for verification recipes:
   - Look for .claude/skills/verify-*/SKILL.md files
   - If a verify recipe exists, follow it
2. If no recipe exists, detect verification tools:
   - package.json scripts (test, test:ci, check, lint, typecheck)
   - Makefile targets (test, check, verify)
   - pyproject.toml (pytest, mypy, ruff)
   - Cargo.toml (cargo test)
   - go test
3. Run detected verification commands
4. Report pass/fail status for each check

${args ? `Focus on: ${args}` : ''}
`

const verify: Command = {
  type: 'prompt',
  name: 'verify',
  description: 'Run project verification (tests, lint, typecheck)',
  progressMessage: 'verifying the project',
  contentLength: 0,
  source: 'builtin',
  async getPromptForCommand(args): Promise<ContentBlockParam[]> {
    return [{ type: 'text', text: VERIFY_PROMPT(args) }]
  },
}

export default verify
