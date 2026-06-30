import type { ContentBlockParam } from '@anthropic-ai/sdk/resources/index.mjs'
import type { Command } from '../../commands.js'

const RUN_PROMPT = (args: string) => `
You are a project runner. Determine how to run this project and execute it.

1. Check for project run recipes:
   - Look for .claude/skills/run-*/SKILL.md files
   - If a run recipe exists, follow it
2. If no recipe exists, infer how to run from:
   - package.json (scripts section)
   - Makefile
   - pyproject.toml
   - docker-compose.yml
   - Cargo.toml
   - go.mod
   - bun.lock / package-lock.json / pnpm-lock.yaml
3. Run the project using the detected method
4. Report the result

${args ? `Additional args: ${args}` : ''}
`

const run: Command = {
  type: 'prompt',
  name: 'run',
  description: 'Run the project using detected or configured run recipes',
  progressMessage: 'running the project',
  contentLength: 0,
  source: 'builtin',
  async getPromptForCommand(args): Promise<ContentBlockParam[]> {
    return [{ type: 'text', text: RUN_PROMPT(args) }]
  },
}

export default run
