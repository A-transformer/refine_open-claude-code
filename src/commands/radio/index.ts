import type { Command } from '../../commands.js'

const radio = {
  type: 'local',
  name: 'radio',
  description: 'Cloud radio feature (not supported locally)',
  supportsNonInteractive: false,
  load: () => import('./radio.js'),
} satisfies Command

export default radio
