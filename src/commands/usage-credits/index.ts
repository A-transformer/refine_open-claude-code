import type { Command } from '../../commands.js'

const usageCredits = {
  type: 'local',
  name: 'usage-credits',
  description: 'Show cloud usage credits (not supported locally)',
  supportsNonInteractive: true,
  load: () => import('./usage-credits.js'),
} satisfies Command

export default usageCredits
