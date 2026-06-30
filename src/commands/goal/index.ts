import type { Command } from '../../commands.js'

const goal = {
  type: 'local',
  name: 'goal',
  description:
    'Set a goal condition and iterate until met. Usage: /goal [condition|clear|stop|off|reset|none|cancel]',
  argumentHint: '[condition]',
  supportsNonInteractive: false,
  load: () => import('./goal.js'),
} satisfies Command

export default goal
