import type { LocalCommandCall } from '../../types/command.js'

const call: LocalCommandCall = async (_args, _context) => {
  return {
    type: 'text',
    value: [
      '/schedule is not supported in local GLM mode.',
      '',
      'This command requires Anthropic cloud scheduling infrastructure.',
      'Cloud scheduling allows running commands at future times.',
      '',
      'For local alternatives, use:',
      '  /loop <interval> <prompt> - repeat on an interval',
      '  /goal <condition> - iterate until a goal is met',
    ].join('\n'),
  }
}

export default { call }
