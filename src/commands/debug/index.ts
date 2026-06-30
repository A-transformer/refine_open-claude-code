import type { Command } from '../../commands.js'

const debug = {
  type: 'local',
  name: 'debug',
  description: 'Toggle debug mode for verbose logging',
  supportsNonInteractive: true,
  load: () => import('./debug.js'),
} satisfies Command

export default debug
