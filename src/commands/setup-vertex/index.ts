import type { Command } from '../../commands.js'

const setupVertex = {
  type: 'local',
  name: 'setup-vertex',
  description: 'Set up Google Vertex AI integration (not needed for local GLM mode)',
  supportsNonInteractive: false,
  load: () => import('./setup-vertex.js'),
} satisfies Command

export default setupVertex
