import type { LocalCommandCall } from '../../types/command.js'

const call: LocalCommandCall = async () => {
  return {
    type: 'text',
    value: '/radio is not supported in local GLM mode. This requires Anthropic cloud infrastructure.',
  }
}

export default { call }
