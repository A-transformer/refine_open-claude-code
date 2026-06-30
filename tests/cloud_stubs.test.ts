import { describe, test, expect } from 'bun:test'

// Test that cloud stub commands return graceful "not supported" messages
// We test the call functions directly

describe('cloud stub commands', () => {
  test('background returns not-supported message', async () => {
    const mod = await import('../src/commands/background/background.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('not supported')
    }
  })

  test('schedule returns not-supported message', async () => {
    const mod = await import('../src/commands/schedule/schedule.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('not supported')
    }
  })

  test('radio returns not-supported message', async () => {
    const mod = await import('../src/commands/radio/radio.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('not supported')
    }
  })

  test('web-setup returns not-supported message', async () => {
    const mod = await import('../src/commands/web-setup/web-setup.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('not supported')
    }
  })

  test('usage-credits returns not-supported message', async () => {
    const mod = await import('../src/commands/usage-credits/usage-credits.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('not supported')
    }
  })

  test('remote-control returns not-supported message', async () => {
    const mod = await import('../src/commands/remote-control/remote-control.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('not supported')
    }
  })

  test('setup-bedrock mentions local mode', async () => {
    const mod = await import('../src/commands/setup-bedrock/setup-bedrock.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('local')
    }
  })

  test('setup-vertex mentions local mode', async () => {
    const mod = await import('../src/commands/setup-vertex/setup-vertex.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('local')
    }
  })

  test('batch returns planning mode message', async () => {
    const mod = await import('../src/commands/batch/batch.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value.toLowerCase()).toContain('planning')
    }
  })
})
