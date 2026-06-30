import { describe, test, expect } from 'bun:test'

/**
 * Regression test for the real REPL command loader path.
 *
 * The runtime executes: (await command.load()).call(args, context)
 * Every lazily-loaded command module must therefore export a named `call`
 * function on the module namespace (not only as `export default { call }`).
 *
 * This test imports each command's index.ts (which defines `load: () => import(...)`)
 * and verifies that the loaded module has a `.call` function.
 */
describe('command loader runtime: load().call is a function', () => {
  const mockContext = {} as any

  test('workflows: load().call is a function and returns text', async () => {
    const cmd = (await import('../src/commands/workflows/index.js')).default
    expect(typeof cmd.load).toBe('function')
    const loaded = await cmd.load()
    expect(typeof loaded.call).toBe('function')
    const result = await loaded.call('list', mockContext)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('workflow')
    }
  })

  test('loop: load().call is a function', async () => {
    const cmd = (await import('../src/commands/loop/index.js')).default
    expect(typeof cmd.load).toBe('function')
    const loaded = await cmd.load()
    expect(typeof loaded.call).toBe('function')
  })

  test('goal: load().call is a function', async () => {
    const cmd = (await import('../src/commands/goal/index.js')).default
    expect(typeof cmd.load).toBe('function')
    const loaded = await cmd.load()
    expect(typeof loaded.call).toBe('function')
  })

  test('fork: load().call is a function', async () => {
    const cmd = (await import('../src/commands/fork/index.js')).default
    expect(typeof cmd.load).toBe('function')
    const loaded = await cmd.load()
    expect(typeof loaded.call).toBe('function')
    const result = await loaded.call('', mockContext)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Usage:')
    }
  })

  test('batch: load().call is a function', async () => {
    const cmd = (await import('../src/commands/batch/index.js')).default
    expect(typeof cmd.load).toBe('function')
    const loaded = await cmd.load()
    expect(typeof loaded.call).toBe('function')
    const result = await loaded.call('', mockContext)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value.toLowerCase()).toContain('planning')
    }
  })

  test('reload-skills: load().call is a function', async () => {
    const cmd = (await import('../src/commands/reload-skills/index.js')).default
    expect(typeof cmd.load).toBe('function')
    const loaded = await cmd.load()
    expect(typeof loaded.call).toBe('function')
    const result = await loaded.call('', mockContext)
    expect(result.type).toBe('text')
  })

  test('run-skill-generator: load().call is a function', async () => {
    const cmd = (await import('../src/commands/run-skill-generator/index.js')).default
    expect(typeof cmd.load).toBe('function')
    const loaded = await cmd.load()
    expect(typeof loaded.call).toBe('function')
  })

  test('debug: load().call is a function', async () => {
    const cmd = (await import('../src/commands/debug/index.js')).default
    expect(typeof cmd.load).toBe('function')
    const loaded = await cmd.load()
    expect(typeof loaded.call).toBe('function')
    const result = await loaded.call('', mockContext)
    expect(result.type).toBe('text')
  })

  test('cd: load().call is a function', async () => {
    const cmd = (await import('../src/commands/cd/index.js')).default
    expect(typeof cmd.load).toBe('function')
    const loaded = await cmd.load()
    expect(typeof loaded.call).toBe('function')
    const result = await loaded.call('', mockContext)
    expect(result.type).toBe('text')
  })

})
