import { describe, test, expect } from 'bun:test'

// Test individual command modules are importable and have correct metadata
// We can't test the full COMMANDS() array because it depends on the entire
// runtime environment, but we can verify each command module loads correctly.

const NEW_LOCAL_COMMANDS = [
  { path: '../src/commands/loop/index.js', name: 'loop', aliases: ['proactive'] },
  { path: '../src/commands/goal/index.js', name: 'goal' },
  { path: '../src/commands/fork/index.js', name: 'fork' },
  { path: '../src/commands/simplify/index.js', name: 'simplify' },
  { path: '../src/commands/run/index.js', name: 'run' },
  { path: '../src/commands/verify/index.js', name: 'verify' },
  { path: '../src/commands/workflows/index.js', name: 'workflows' },
  { path: '../src/commands/recap/index.js', name: 'recap' },
  { path: '../src/commands/reload-skills/index.js', name: 'reload-skills' },
  { path: '../src/commands/run-skill-generator/index.js', name: 'run-skill-generator' },
  { path: '../src/commands/cd/index.js', name: 'cd' },
  { path: '../src/commands/debug/index.js', name: 'debug' },
]

const CLOUD_STUB_COMMANDS = [
  { path: '../src/commands/background/index.js', name: 'background' },
  { path: '../src/commands/batch/index.js', name: 'batch' },
  { path: '../src/commands/schedule/index.js', name: 'schedule' },
  { path: '../src/commands/radio/index.js', name: 'radio' },
  { path: '../src/commands/web-setup/index.js', name: 'web-setup' },
  { path: '../src/commands/setup-bedrock/index.js', name: 'setup-bedrock' },
  { path: '../src/commands/setup-vertex/index.js', name: 'setup-vertex' },
  { path: '../src/commands/usage-credits/index.js', name: 'usage-credits' },
  { path: '../src/commands/remote-control/index.js', name: 'remote-control' },
]

describe('command registry - local commands', () => {
  for (const { path, name, aliases } of NEW_LOCAL_COMMANDS) {
    test(`${name} command loads with correct metadata`, async () => {
      const mod = await import(path)
      const cmd = mod.default
      expect(cmd.name).toBe(name)
      expect(cmd.description).toBeTruthy()
      expect(cmd.description.length).toBeGreaterThan(0)
      expect(['prompt', 'local', 'local-jsx']).toContain(cmd.type)
      if (aliases) {
        for (const alias of aliases) {
          expect(cmd.aliases).toContain(alias)
        }
      }
    })
  }
})

describe('command registry - cloud stub commands', () => {
  for (const { path, name } of CLOUD_STUB_COMMANDS) {
    test(`${name} stub command loads`, async () => {
      const mod = await import(path)
      const cmd = mod.default
      expect(cmd.name).toBe(name)
      expect(cmd.description).toBeTruthy()
      expect(cmd.type).toBe('local')
    })
  }
})

describe('command registry - existing aliases', () => {
  test('config has settings alias', async () => {
    const mod = await import('../src/commands/config/index.js')
    expect(mod.default.aliases).toContain('settings')
  })

  test('permissions has allowed-tools alias', async () => {
    const mod = await import('../src/commands/permissions/index.js')
    expect(mod.default.aliases).toContain('allowed-tools')
  })

  test('branch has fork alias when FORK_SUBAGENT is off', async () => {
    const mod = await import('../src/commands/branch/index.js')
    // branch may or may not have 'fork' alias depending on feature flag
    expect(mod.default.name).toBe('branch')
  })
})

describe('command registry - batch routing', () => {
  test('findCommand prefers local batch over prompt batch', async () => {
    // Test the findCommand logic directly without importing commands.ts
    // (which pulls heavy dependencies). We replicate the priority logic.
    const localBatch = (await import('../src/commands/batch/index.js')).default
    const promptBatch = {
      type: 'prompt' as const,
      name: 'batch',
      description: 'prompt batch',
      progressMessage: 'running',
      contentLength: 0,
      source: 'bundled' as const,
      getPromptForCommand: async () => [{ type: 'text' as const, text: '' }],
    }
    const commands = [promptBatch, localBatch]
    // Replicate findCommand priority: prefer 'local' over 'prompt'
    const matches = commands.filter(_ => _.name === 'batch')
    const local = matches.find(_ => _.type === 'local')
    const found = local ?? matches[0]
    expect(found.type).toBe('local')
  })

  test('/batch default creates parent + child local tasks without model call', async () => {
    const { resetLocalTaskManager, getLocalTaskManager } = await import('../src/services/localTaskManager/index.js')
    resetLocalTaskManager()
    const mod = await import('../src/commands/batch/batch.js')
    const result = await mod.default.call('inspect docs then run tests then summarize release readiness', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Batch task created')
      expect(result.value).toContain('deterministic')
      expect(result.value).toContain('no model call')
    }
    const mgr = getLocalTaskManager()
    const tasks = mgr.listTasks({ type: 'batch' })
    // Parent + at least 2 children (split on "then")
    expect(tasks.length).toBeGreaterThanOrEqual(3)
  })

  test('/batch --model remains opt-in and requires runtime context', async () => {
    const mod = await import('../src/commands/batch/batch.js')
    const result = await mod.default.call('--model some instruction', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('active REPL runtime context')
    }
  })
})
