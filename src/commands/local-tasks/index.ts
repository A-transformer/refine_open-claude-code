import type { Command } from '../../commands.js'

const localTasks = {
  type: 'local',
  name: 'local-tasks',
  aliases: ['lt'],
  description:
    'View and manage local tasks (loop, goal, batch, fork). Usage: /local-tasks [view <id> | clear | active]',
  argumentHint: '[view <id> | clear | active]',
  supportsNonInteractive: true,
  load: () => import('./local-tasks.js'),
} satisfies Command

export default localTasks
