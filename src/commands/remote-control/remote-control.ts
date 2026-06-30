import type { LocalCommandCall } from '../../types/command.js'

const call: LocalCommandCall = async () => {
  return {
    type: 'text',
    value: [
      '/remote-control is not supported in local GLM mode.',
      '',
      'This requires the Anthropic Remote Control bridge for',
      'controlling Claude Code from mobile/web clients.',
    ].join('\n'),
  }
}

export default { call }
