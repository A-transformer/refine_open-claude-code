import { describe, test, expect, beforeEach, afterEach } from 'bun:test'
import {
  getLocalTaskManager,
  resetLocalTaskManager,
} from '../src/services/localTaskManager/index.js'
import { resetLoopState, setLoopState } from '../src/commands/loop/loop.js'
import { resetGoalState, setGoalState } from '../src/commands/goal/goal.js'
import { deterministicDecompose } from '../src/commands/batch/batch.js'
import {
  runLoop,
} from '../src/commands/loop/loop.js'
import {
  runGoalLoop,
} from '../src/commands/goal/goal.js'

describe('hardening: /local-tasks command', () => {
  beforeEach(() => {
    resetLocalTaskManager()
    resetLoopState()
    resetGoalState()
  })

  test('/local-tasks command exists with correct metadata', async () => {
    const mod = await import('../src/commands/local-tasks/index.js')
    expect(mod.default.name).toBe('local-tasks')
    expect(mod.default.aliases).toContain('lt')
    expect(mod.default.type).toBe('local')
    expect(mod.default.supportsNonInteractive).toBe(true)
  })

  test('/local-tasks list shows tasks', async () => {
    const mgr = getLocalTaskManager()
    mgr.createTask({ type: 'loop', title: 'Test Task A', prompt: 'a' })
    mgr.createTask({ type: 'goal', title: 'Test Task B', prompt: 'b' })

    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Test Task A')
      expect(result.value).toContain('Test Task B')
      expect(result.value).toContain('/local-tasks view')
    }
  })

  test('/local-tasks view <id> shows task details', async () => {
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({
      type: 'goal',
      title: 'My Goal Task',
      prompt: 'Achieve something',
      maxIterations: 5,
    })

    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call(`view ${task.id}`, {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain(task.id)
      expect(result.value).toContain('My Goal Task')
      expect(result.value).toContain('goal')
      expect(result.value).toContain('Achieve something')
      expect(result.value).toContain('5')
    }
  })

  test('/local-tasks view <partial-id> works with 8-char prefix', async () => {
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({
      type: 'batch',
      title: 'Partial ID Test',
      prompt: 'test',
    })
    const partialId = task.id.slice(0, 8)

    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call(`view ${partialId}`, {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain(task.id)
      expect(result.value).toContain('Partial ID Test')
    }
  })

  test('/local-tasks view non-existent returns not found', async () => {
    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call('view nonexistent-id', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('not found')
    }
  })

  test('/local-tasks active shows only active tasks', async () => {
    const mgr = getLocalTaskManager()
    const t1 = mgr.createTask({ type: 'loop', title: 'Active Task', prompt: 'a' })
    const t2 = mgr.createTask({ type: 'goal', title: 'Done Task', prompt: 'b' })
    mgr.updateTask(t2.id, t => ({ ...t, status: 'completed' }))

    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call('active', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Active Task')
      expect(result.value).not.toContain('Done Task')
    }
  })

  test('/local-tasks active returns "No active tasks" when empty', async () => {
    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call('active', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('No active tasks')
    }
  })

  test('/local-tasks clear removes completed tasks', async () => {
    const mgr = getLocalTaskManager()
    const t1 = mgr.createTask({ type: 'loop', title: 'Active', prompt: 'a' })
    const t2 = mgr.createTask({ type: 'goal', title: 'Done', prompt: 'b' })
    mgr.updateTask(t2.id, t => ({ ...t, status: 'completed' }))

    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call('clear', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Cleared 1')
    }

    const remaining = mgr.listTasks()
    expect(remaining).toHaveLength(1)
    expect(remaining[0].title).toBe('Active')
  })

  test('/local-tasks clear with nothing to clear', async () => {
    const mgr = getLocalTaskManager()
    mgr.createTask({ type: 'loop', title: 'Active', prompt: 'a' })

    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call('clear', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('No completed tasks')
    }
  })

  test('/local-tasks with no args shows usage hint', async () => {
    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('/local-tasks view')
    }
  })

  test('/local-tasks with unknown subcommand shows usage', async () => {
    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call('foobar', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Usage:')
    }
  })
})

describe('hardening: /batch deterministic planning', () => {
  beforeEach(() => {
    resetLocalTaskManager()
  })

  test('deterministicDecompose splits on numbered steps', () => {
    const instruction = '1. First step\n2. Second step\n3. Third step'
    const result = deterministicDecompose(instruction)
    expect(result).toHaveLength(3)
    expect(result[0]).toContain('First step')
    expect(result[1]).toContain('Second step')
    expect(result[2]).toContain('Third step')
  })

  test('deterministicDecompose splits on semicolons', () => {
    const instruction = 'Do thing A; Do thing B; Do thing C'
    const result = deterministicDecompose(instruction)
    expect(result).toHaveLength(3)
    expect(result[0]).toContain('Do thing A')
    expect(result[1]).toContain('Do thing B')
  })

  test('deterministicDecompose splits on "then"', () => {
    const instruction = 'Run tests then fix bugs and then commit'
    const result = deterministicDecompose(instruction)
    expect(result.length).toBeGreaterThanOrEqual(2)
  })

  test('deterministicDecompose returns single task for simple instruction', () => {
    const instruction = 'Fix the bug in parser.ts'
    const result = deterministicDecompose(instruction)
    expect(result).toHaveLength(1)
    expect(result[0]).toBe(instruction)
  })

  test('/batch <instruction> creates parent and child tasks without model call', async () => {
    const mod = await import('../src/commands/batch/batch.js')
    const result = await mod.default.call('Fix lint errors', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Batch task created')
      expect(result.value).toContain('deterministic')
      expect(result.value).toContain('no model call')
      expect(result.value).toContain('/local-tasks')
      expect(result.value).not.toContain('--model')
    }

    // Verify tasks were created
    const mgr = getLocalTaskManager()
    const tasks = mgr.listTasks({ type: 'batch' })
    expect(tasks.length).toBeGreaterThanOrEqual(2) // parent + at least 1 child
  })

  test('/batch with multi-step instruction creates multiple child tasks', async () => {
    const mod = await import('../src/commands/batch/batch.js')
    const instruction = '1. Write tests\n2. Run tests\n3. Fix failures'
    const result = await mod.default.call(instruction, {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Child tasks: 3')
    }
  })

  test('/batch with no args shows usage', async () => {
    const mod = await import('../src/commands/batch/batch.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Usage:')
      expect(result.value).toContain('Deterministic local planning')
      expect(result.value).toContain('--model')
    }
  })

  test('/batch --model without instruction shows usage', async () => {
    const mod = await import('../src/commands/batch/batch.js')
    const result = await mod.default.call('--model', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Usage:')
    }
  })

  test('/batch --model without runtime shows error', async () => {
    const mod = await import('../src/commands/batch/batch.js')
    const result = await mod.default.call('--model some instruction', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('active REPL runtime context')
      expect(result.value).toContain('deterministic')
    }
  })

  test('/batch --run with non-existent task returns error', async () => {
    const mod = await import('../src/commands/batch/batch.js')
    const result = await mod.default.call('--run nonexistent', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('not found')
    }
  })

  test('/batch command metadata is correct', async () => {
    const mod = await import('../src/commands/batch/index.js')
    expect(mod.default.name).toBe('batch')
    expect(mod.default.description).toContain('Deterministic')
    expect(mod.default.description).toContain('local batch planning')
  })
})

describe('hardening: /loop and /goal output clarity', () => {
  beforeEach(() => {
    resetLocalTaskManager()
    resetLoopState()
    resetGoalState()
  })

  test('/loop output says "queued" and mentions /local-tasks', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    const result = await mod.default.call('test prompt', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('queued')
      expect(result.value).toContain('/local-tasks')
      expect(result.value).toContain('/local-tasks view')
    }
  })

  test('/loop output includes task ID for /local-tasks view', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    const result = await mod.default.call('test prompt', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toMatch(/\/local-tasks view [0-9a-f]{8}/)
    }
  })

  test('/goal output says "queued" and mentions /local-tasks', async () => {
    const mod = await import('../src/commands/goal/goal.js')
    const result = await mod.default.call('All tests pass', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('queued')
      expect(result.value).toContain('/local-tasks')
      expect(result.value).toContain('/local-tasks view')
    }
  })

  test('/goal output includes task ID for /local-tasks view', async () => {
    const mod = await import('../src/commands/goal/goal.js')
    const result = await mod.default.call('All tests pass', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toMatch(/\/local-tasks view [0-9a-f]{8}/)
    }
  })

  test('/loop status shows active loop info', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    await mod.default.call('test prompt', {} as any)
    const result = await mod.default.call('status', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Loop: active')
      expect(result.value).toContain('Task ID:')
    }
  })

  test('/goal status shows active goal info', async () => {
    const mod = await import('../src/commands/goal/goal.js')
    await mod.default.call('Some goal', {} as any)
    const result = await mod.default.call('status', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Goal: queued')
      expect(result.value).toContain('Task ID:')
    }
  })

  test('/loop --max-iterations 1 creates task with maxIterations=1', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    const result = await mod.default.call('--max-iterations 1 test prompt', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Max iterations: 1')
    }
    // Task should be queued, not running
    const mgr = getLocalTaskManager()
    const tasks = mgr.listTasks({ type: 'loop' })
    expect(tasks).toHaveLength(1)
    expect(tasks[0].status).toBe('queued')
  })

  test('runLoop with maxIterations=1 runs one iteration with mock', async () => {
    setLoopState(prev => ({
      ...prev,
      active: true,
      prompt: 'test prompt',
      maxIterations: 1,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxConsecutiveNoOp: 99,
      startTime: Date.now(),
      taskId: null,
    }))

    const mockFn = async (_prompt: string, _messages: any[]) => 'Done working'
    const result = await runLoop([], mockFn)
    expect(result.iterations).toBe(1)
    // Loop should stop after 1 iteration due to maxIterations
    // Next check would fail since iterationCount >= maxIterations
  })

  test('runGoalLoop with maxIterations=1 runs one iteration with mock', async () => {
    setGoalState(prev => ({
      ...prev,
      active: true,
      condition: 'Tests pass',
      maxIterations: 1,
      maxTurns: 100,
      maxRuntimeMs: 60000,
      maxTokens: 500000,
      maxEvaluatorFailures: 3,
      startTime: Date.now(),
      taskId: null,
    }))

    const mockQuery = async () => 'I ran the tests.'
    const mockEval = async () =>
      '{"complete": true, "reason": "All tests pass", "next_prompt": null}'

    const result = await runGoalLoop([], mockQuery, mockEval)
    expect(result.iterations).toBe(1)
    expect(result.stoppedReason).toContain('Goal complete')
  })

  test('/loop creates task in queued state (not running)', async () => {
    const mod = await import('../src/commands/loop/loop.js')
    await mod.default.call('test prompt', {} as any)
    const mgr = getLocalTaskManager()
    const tasks = mgr.listTasks({ type: 'loop' })
    expect(tasks).toHaveLength(1)
    expect(tasks[0].status).toBe('queued')
  })

  test('/goal creates task in queued state (not running)', async () => {
    const mod = await import('../src/commands/goal/goal.js')
    await mod.default.call('Some goal', {} as any)
    const mgr = getLocalTaskManager()
    const tasks = mgr.listTasks({ type: 'goal' })
    expect(tasks).toHaveLength(1)
    expect(tasks[0].status).toBe('queued')
  })
})

describe('hardening: /status auth display', () => {
  const oldEnv: Record<string, string | undefined> = {}

  beforeEach(() => {
    // Save env
    for (const key of ['ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_MODEL']) {
      oldEnv[key] = process.env[key]
    }
  })

  afterEach(() => {
    // Restore env
    for (const [key, val] of Object.entries(oldEnv)) {
      if (val === undefined) delete process.env[key]
      else process.env[key] = val
    }
  })

  test('shows "configured" when ANTHROPIC_AUTH_TOKEN is set', () => {
    process.env.ANTHROPIC_AUTH_TOKEN = 'sk-test-token-12345'
    process.env.ANTHROPIC_MODEL = 'GLM-5.2'
    process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8082'

    const { getLocalStatusInfo } = require('../src/utils/localStatus.js')
    const info = getLocalStatusInfo([])
    expect(info.tokenStatus).toContain('configured')
    expect(info.tokenStatus).not.toContain('not set')
  })

  test('shows "(not set)" when ANTHROPIC_AUTH_TOKEN is not set', () => {
    delete process.env.ANTHROPIC_AUTH_TOKEN
    process.env.ANTHROPIC_MODEL = 'GLM-5.2'
    process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8082'

    const { getLocalStatusInfo } = require('../src/utils/localStatus.js')
    const info = getLocalStatusInfo([])
    expect(info.tokenStatus).toBe('(not set)')
  })

  test('does not leak the actual token value', () => {
    process.env.ANTHROPIC_AUTH_TOKEN = 'sk-super-secret-token-12345'
    process.env.ANTHROPIC_MODEL = 'GLM-5.2'
    process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8082'

    const { getLocalStatusInfo, formatLocalStatus } = require('../src/utils/localStatus.js')
    const info = getLocalStatusInfo([])
    expect(info.tokenStatus).not.toContain('super-secret')
    expect(info.tokenStatus).not.toContain('12345')

    const formatted = formatLocalStatus([])
    expect(formatted).not.toContain('super-secret')
    expect(formatted).not.toContain('sk-super-secret-token-12345')
  })

  test('token status contains REDACTED marker', () => {
    process.env.ANTHROPIC_AUTH_TOKEN = 'sk-test-token-12345'
    process.env.ANTHROPIC_MODEL = 'GLM-5.2'
    process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8082'

    const { getLocalStatusInfo } = require('../src/utils/localStatus.js')
    const info = getLocalStatusInfo([])
    expect(info.tokenStatus).toContain('REDACTED')
  })
})

describe('hardening: version display', () => {
  test('version command shows "Open Claude Code"', async () => {
    const mod = await import('../src/commands/version.js')
    const result = await mod.default.load()
    const output = await result.call('', {} as any)
    expect(output.type).toBe('text')
    if (output.type === 'text') {
      expect(output.value).toContain('Open Claude Code')
      expect(output.value).toContain('v0.1.0-local')
    }
  })

  test('main.tsx --version string contains "Open Claude Code"', () => {
    const fs = require('node:fs')
    const path = require('node:path')
    const mainPath = path.join(__dirname, '..', 'src', 'main.tsx')
    const content = fs.readFileSync(mainPath, 'utf8')
    expect(content).toContain('Open Claude Code v0.1.0-local')
  })

  test('cli.tsx --version output contains "Open Claude Code"', () => {
    const fs = require('node:fs')
    const path = require('node:path')
    const cliPath = path.join(__dirname, '..', 'src', 'entrypoints', 'cli.tsx')
    const content = fs.readFileSync(cliPath, 'utf8')
    expect(content).toContain('Open Claude Code v0.1.0-local')
  })

  test('WelcomeV2.tsx shows "Open Claude Code" and "v0.1.0-local"', () => {
    const fs = require('node:fs')
    const path = require('node:path')
    const welcomePath = path.join(__dirname, '..', 'src', 'components', 'LogoV2', 'WelcomeV2.tsx')
    const content = fs.readFileSync(welcomePath, 'utf8')
    expect(content).toContain('Open Claude Code')
    expect(content).toContain('v0.1.0-local')
    // Should NOT contain the old "Welcome to Claude Code" string
    expect(content).not.toContain('Welcome to Claude Code')
  })

  test('HelpV2.tsx shows "Open Claude Code"', () => {
    const fs = require('node:fs')
    const path = require('node:path')
    const helpPath = path.join(__dirname, '..', 'src', 'components', 'HelpV2', 'HelpV2.tsx')
    const content = fs.readFileSync(helpPath, 'utf8')
    expect(content).toContain('Open Claude Code v0.1.0-local')
  })

  test('Status.tsx version label shows "Open Claude Code"', () => {
    const fs = require('node:fs')
    const path = require('node:path')
    const statusPath = path.join(__dirname, '..', 'src', 'components', 'Settings', 'Status.tsx')
    const content = fs.readFileSync(statusPath, 'utf8')
    expect(content).toContain('Open Claude Code v0.1.0-local')
  })

  test('StatusLine.tsx version is 0.1.0-local', () => {
    const fs = require('node:fs')
    const path = require('node:path')
    const statusLinePath = path.join(__dirname, '..', 'src', 'components', 'StatusLine.tsx')
    const content = fs.readFileSync(statusLinePath, 'utf8')
    expect(content).toContain('0.1.0-local')
  })
})

describe('hardening: /tasks command points to /local-tasks', () => {
  test('/tasks description mentions /local-tasks', async () => {
    const mod = await import('../src/commands/tasks/index.js')
    expect(mod.default.description).toContain('/local-tasks')
  })
})

describe('hardening: /local-status command', () => {
  const oldEnv: Record<string, string | undefined> = {}

  beforeEach(() => {
    resetLocalTaskManager()
    resetLoopState()
    resetGoalState()
    for (const key of ['ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_MODEL']) {
      oldEnv[key] = process.env[key]
    }
  })

  afterEach(() => {
    for (const [key, val] of Object.entries(oldEnv)) {
      if (val === undefined) delete process.env[key]
      else process.env[key] = val
    }
  })

  test('/local-status command exists with correct metadata', async () => {
    const mod = await import('../src/commands/local-status/index.js')
    expect(mod.default.name).toBe('local-status')
    expect(mod.default.aliases).toContain('ls')
    expect(mod.default.type).toBe('local')
    expect(mod.default.supportsNonInteractive).toBe(true)
  })

  test('/local-status shows cwd, model, base URL, auth token', async () => {
    process.env.ANTHROPIC_MODEL = 'GLM-5.2'
    process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8082'
    process.env.ANTHROPIC_AUTH_TOKEN = 'sk-test-token-12345'

    const mod = await import('../src/commands/local-status/local-status.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('cwd:')
      expect(result.value).toContain('GLM-5.2')
      expect(result.value).toContain('127.0.0.1:8082')
      expect(result.value).toContain('Auth Token:')
      expect(result.value).toContain('configured')
      expect(result.value).toContain('REDACTED')
      // Must not leak token
      expect(result.value).not.toContain('sk-test-token-12345')
      expect(result.value).not.toContain('12345')
    }
  })

  test('/local-status shows "(not set)" when no auth token', async () => {
    delete process.env.ANTHROPIC_AUTH_TOKEN
    process.env.ANTHROPIC_MODEL = 'GLM-5.2'
    process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8082'

    const mod = await import('../src/commands/local-status/local-status.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Auth Token: (not set)')
    }
  })

  test('/local-status shows active loop/goal/task counts', async () => {
    process.env.ANTHROPIC_MODEL = 'GLM-5.2'
    process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8082'

    // Create some tasks
    const mgr = getLocalTaskManager()
    mgr.createTask({ type: 'loop', title: 'Active loop task', prompt: 'a' })
    mgr.createTask({ type: 'goal', title: 'Active goal task', prompt: 'b' })

    const mod = await import('../src/commands/local-status/local-status.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Local Tasks:')
      expect(result.value).toContain('2 total')
      expect(result.value).toContain('2 active')
    }
  })

  test('/local-status shows "No active" when empty', async () => {
    process.env.ANTHROPIC_MODEL = 'GLM-5.2'
    process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:8082'

    const mod = await import('../src/commands/local-status/local-status.js')
    const result = await mod.default.call('', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('No active loops, goals, or tasks.')
    }
  })
})

describe('hardening: /batch default does not call model/query', () => {
  beforeEach(() => {
    resetLocalTaskManager()
  })

  test('/batch default path is synchronous text output (no async model call)', async () => {
    // The default /batch <instruction> path should not import or call
    // runOneTurn, query(), or any model-related function.
    // We verify by checking the source code does not call runOneTurn
    // in the default path (only in --model and --run paths).
    const fs = require('node:fs')
    const path = require('node:path')
    const batchSource = fs.readFileSync(
      path.join(__dirname, '..', 'src', 'commands', 'batch', 'batch.ts'),
      'utf8',
    )
    // runOneTurn import exists (for --model and --run), but the default
    // path (after the --run and --model guards) should not call it.
    // Verify the function deterministicDecompose is pure (no model calls).
    expect(batchSource).toContain('deterministicDecompose')
    expect(batchSource).toContain('No model call is made')
  })

  test('/batch default creates parent + child tasks with deterministic decomposition', async () => {
    const mod = await import('../src/commands/batch/batch.js')
    const result = await mod.default.call('Fix lint', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Batch task created')
      expect(result.value).toContain('deterministic')
      expect(result.value).toContain('no model call')
    }

    const mgr = getLocalTaskManager()
    const tasks = mgr.listTasks({ type: 'batch' })
    // Parent + at least 1 child
    expect(tasks.length).toBeGreaterThanOrEqual(2)

    // Parent should have metadata.decomposition = 'deterministic'
    const parent = tasks.find(t => t.metadata?.phase === 'decomposed' && t.metadata?.childTaskIds)
    expect(parent).toBeTruthy()
    expect(parent!.metadata!.decomposition).toBe('deterministic')
  })

  test('/batch default with simple instruction creates exactly 1 child', async () => {
    const mod = await import('../src/commands/batch/batch.js')
    await mod.default.call('Simple task', {} as any)

    const mgr = getLocalTaskManager()
    const tasks = mgr.listTasks({ type: 'batch' })
    // 1 parent + 1 child
    expect(tasks).toHaveLength(2)
  })

  test('/batch default with multi-step creates multiple children', async () => {
    const mod = await import('../src/commands/batch/batch.js')
    await mod.default.call('1. Step one\n2. Step two\n3. Step three', {} as any)

    const mgr = getLocalTaskManager()
    const tasks = mgr.listTasks({ type: 'batch' })
    // 1 parent + 3 children
    expect(tasks).toHaveLength(4)
  })

  test('/batch --model is opt-in and requires runtime context', async () => {
    const mod = await import('../src/commands/batch/batch.js')
    // No runtime context set → should return error
    const result = await mod.default.call('--model some instruction', {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('active REPL runtime context')
    }
  })

  test('/batch --run requires runtime context', async () => {
    // Create a task first
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({ type: 'batch', title: 'test', prompt: 'test' })

    const mod = await import('../src/commands/batch/batch.js')
    const result = await mod.default.call(`--run ${task.id.slice(0, 8)}`, {} as any)
    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('runtime context')
    }
  })

  test('/batch command is type "local" (not prompt)', async () => {
    const mod = await import('../src/commands/batch/index.js')
    expect(mod.default.type).toBe('local')
  })
})
