import { describe, test, expect } from 'bun:test'

describe('/btw command', () => {
  test('btw command exists and has correct metadata', async () => {
    const btw = (await import('../src/commands/btw/index.js')).default
    expect(btw.name).toBe('btw')
    expect(btw.description).toContain('side question')
    expect(btw.type).toBe('local-jsx')
  })
})
