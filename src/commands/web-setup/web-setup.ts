import type { LocalCommandCall } from '../../types/command.js'

const call: LocalCommandCall = async () => {
  return {
    type: 'text',
    value: '/web-setup is not supported in local GLM mode. This requires Anthropic cloud (Claude Code on the web).',
  }
}

export default { call }
