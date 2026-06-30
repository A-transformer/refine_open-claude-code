import type { Command } from '../../commands.js'

const batch = {
  type: 'local',
  name: 'batch',
  description:
    'Deterministic local batch planning. Usage: /batch <instruction> | /batch --run <id> | /batch --model <instruction>',
  argumentHint: '<instruction>',
  supportsNonInteractive: false,
  load: () => import('./batch.js'),
} satisfies Command

export default batch
