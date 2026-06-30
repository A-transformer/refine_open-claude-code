import type { LocalCommandCall } from '../../types/command.js'

const call: LocalCommandCall = async () => {
  return {
    type: 'text',
    value: [
      '/setup-vertex is not applicable in local GLM mode.',
      '',
      'Google Vertex AI setup is for configuring Claude Code to use',
      'Google Cloud Vertex AI as the model provider.',
      '',
      'Current configuration uses a local OpenAI-compatible backend:',
      `  ANTHROPIC_BASE_URL=${process.env.ANTHROPIC_BASE_URL || '(not set)'}`,
      `  ANTHROPIC_MODEL=${process.env.ANTHROPIC_MODEL || '(not set)'}`,
    ].join('\n'),
  }
}

export default { call }
