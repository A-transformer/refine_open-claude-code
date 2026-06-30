import type { Command } from '../../commands.js'

const fork = {
  type: 'local',
  name: 'fork',
  description:
    'Spawn a background subagent with a directive. Falls back to /branch if background runtime unavailable.',
  argumentHint: '<directive>',
  supportsNonInteractive: false,
  load: () => import('./fork.js'),
} satisfies Command

export default fork
