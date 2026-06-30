import type { Command } from '../../commands.js'

const schedule = {
  type: 'local',
  name: 'schedule',
  description: 'Schedule a command for later (cloud feature)',
  supportsNonInteractive: false,
  load: () => import('./schedule.js'),
} satisfies Command

export default schedule
