import { describe, test, expect } from 'bun:test'

describe('/tasks command', () => {
  test('tasks command exists and has correct metadata', async () => {
    const tasks = (await import('../src/commands/tasks/index.js')).default
    expect(tasks.name).toBe('tasks')
    expect(tasks.description).toContain('background tasks')
    expect(tasks.aliases).toContain('bashes')
  })
})
