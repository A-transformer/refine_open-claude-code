import type { Command } from '../../commands.js'

const remoteControl = {
  type: 'local',
  name: 'remote-control',
  description: 'Remote control bridge (cloud feature)',
  supportsNonInteractive: false,
  load: () => import('./remote-control.js'),
} satisfies Command

export default remoteControl
