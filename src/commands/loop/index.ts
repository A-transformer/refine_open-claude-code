import type { Command } from '../../commands.js'

const loop = {
  type: 'local',
  name: 'loop',
  aliases: ['proactive'],
  description:
    'Repeat a prompt on an interval or in self-paced mode. Usage: /loop [interval] [prompt]',
  argumentHint: '[interval] [prompt]',
  supportsNonInteractive: false,
  load: () => import('./loop.js'),
} satisfies Command

export default loop
