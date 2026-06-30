import type { LocalCommandCall } from '../../types/command.js'

const call: LocalCommandCall = async () => {
  return {
    type: 'text',
    value: [
      '/usage-credits is not supported in local GLM mode.',
      '',
      'Cloud usage credits require an Anthropic subscription account.',
      '',
      'For local usage estimation, use /usage or /cost.',
    ].join('\n'),
  }
}

export default { call }
