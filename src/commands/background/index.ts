import type { Command } from '../../commands.js'

const background = {
  type: 'local',
  name: 'background',
  description: 'Run a task in the background (cloud feature)',
  supportsNonInteractive: false,
  load: () => import('./background.js'),
} satisfies Command

export default background
