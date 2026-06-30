import type { Command } from '../../commands.js'

const webSetup = {
  type: 'local',
  name: 'web-setup',
  description: 'Set up Claude Code on the web (cloud feature)',
  supportsNonInteractive: false,
  load: () => import('./web-setup.js'),
} satisfies Command

export default webSetup
