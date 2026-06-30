import type { Command } from '../../commands.js'

const localStatus = {
  type: 'local',
  name: 'local-status',
  aliases: ['ls'],
  description:
    'Show local status: cwd, model, base URL, auth token, active loops/goals/tasks',
  supportsNonInteractive: true,
  load: () => import('./local-status.js'),
} satisfies Command

export default localStatus
