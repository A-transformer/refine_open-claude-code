import type { Command } from '../../commands.js'

const setupBedrock = {
  type: 'local',
  name: 'setup-bedrock',
  description: 'Set up AWS Bedrock integration (not needed for local GLM mode)',
  supportsNonInteractive: false,
  load: () => import('./setup-bedrock.js'),
} satisfies Command

export default setupBedrock
