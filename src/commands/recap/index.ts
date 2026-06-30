import type { ContentBlockParam } from '@anthropic-ai/sdk/resources/index.mjs'
import type { Command } from '../../commands.js'

const RECAP_PROMPT = `
Provide a concise recap of the current conversation session:
1. What was the initial goal or task?
2. What has been accomplished so far?
3. What is the current state?
4. What remains to be done?
5. Any blockers or issues encountered?

Keep the recap brief and focused on actionable information.
`

const recap: Command = {
  type: 'prompt',
  name: 'recap',
  description: 'Summarize the current session',
  progressMessage: 'recapping the session',
  contentLength: RECAP_PROMPT.length,
  source: 'builtin',
  async getPromptForCommand(): Promise<ContentBlockParam[]> {
    return [{ type: 'text', text: RECAP_PROMPT }]
  },
}

export default recap
