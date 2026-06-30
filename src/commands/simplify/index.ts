import type { ContentBlockParam } from '@anthropic-ai/sdk/resources/index.mjs'
import type { Command } from '../../commands.js'

const SIMPLIFY_PROMPT = `
You are a code simplification expert. Analyze the current codebase changes and provide recommendations for:

1. Code that can be simplified or refactored
2. Redundant or duplicate logic that can be consolidated
3. Overly complex implementations that could be cleaner
4. Dead code or unnecessary abstractions
5. Opportunities to use standard library functions

Focus on the current git diff. Run:
- \`git diff\` to see uncommitted changes
- \`git diff --stat\` for a summary

Provide specific, actionable suggestions with file paths and line references.
Do NOT make changes — only suggest them.
`

const simplify: Command = {
  type: 'prompt',
  name: 'simplify',
  description: 'Review current changes for simplification opportunities',
  progressMessage: 'analyzing for simplification opportunities',
  contentLength: SIMPLIFY_PROMPT.length,
  source: 'builtin',
  async getPromptForCommand(): Promise<ContentBlockParam[]> {
    return [{ type: 'text', text: SIMPLIFY_PROMPT }]
  },
}

export default simplify
