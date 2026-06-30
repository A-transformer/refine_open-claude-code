import { describe, test, expect, beforeEach, afterEach } from 'bun:test'
import {
  getRuntimeContext,
  setRuntimeContext,
  ensureRuntimeContextFromToolUseContext,
  type RuntimeContext,
} from '../src/services/runtimeContext.js'
import { resetLocalTaskManager } from '../src/services/localTaskManager/index.js'
import type { ToolUseContext } from '../src/Tool.js'

/**
 * Build a minimal mock ToolUseContext for testing the bridge.
 * The real REPL passes a full ToolUseContext; we include only the fields
 * that ensureRuntimeContextFromToolUseContext reads.
 */
function makeMockToolUseContext(overrides: Partial<ToolUseContext> = {}): ToolUseContext {
  return {
    abortController: new AbortController(),
    messages: [],
    options: {
      commands: [],
      debug: false,
      mainLoopModel: 'test-model',
      tools: [],
      verbose: false,
      thinkingConfig: { type: 'disabled' },
      mcpClients: [],
      mcpResources: {},
      isNonInteractiveSession: false,
      agentDefinitions: { allowedAgentTypes: null, agentDefinitions: [] },
    },
    readFileState: new Map(),
    getAppState: () => ({} as any),
    setAppState: () => {},
    setMessages: () => {},
    updateFileHistoryState: () => {},
    updateAttributionState: () => {},
    setInProgressToolUseIDs: () => {},
    setResponseLength: () => {},
    onChangeAPIKey: () => {},
    ...overrides,
  } as unknown as ToolUseContext
}

/**
 * Regression tests for the RuntimeContext bridge.
 *
 * The real REPL executes local slash commands via:
 *   const mod = await command.load()
 *   const result = await mod.call(args, context)
 *
 * The context is a ToolUseContext, but commands like /workflows run, /fork,
 * /batch --run use getRuntimeContext() — a separate singleton.
 * The bridge (ensureRuntimeContextFromToolUseContext) derives a RuntimeContext
 * from the ToolUseContext so local commands can access it.
 */
describe('RuntimeContext bridge', () => {
  beforeEach(() => {
    setRuntimeContext(null)
    resetLocalTaskManager()
  })

  afterEach(() => {
    setRuntimeContext(null)
  })

  test('ensureRuntimeContextFromToolUseContext sets context when none exists', () => {
    expect(getRuntimeContext()).toBeNull()

    const mockCtx = makeMockToolUseContext({ messages: [{ type: 'user', content: 'hi' } as any] })
    const ctx = ensureRuntimeContextFromToolUseContext(mockCtx, '/test/cwd')

    expect(ctx).not.toBeNull()
    expect(ctx.cwd).toBe('/test/cwd')
    expect(ctx.abortController).toBe(mockCtx.abortController)
    // messages is copied via Array.from, so same content but not same identity
    expect(ctx.messages).toEqual(mockCtx.messages)
    expect(Array.isArray(ctx.messages)).toBe(true)
    expect(getRuntimeContext()).toBe(ctx)
  })

  test('ensureRuntimeContextFromToolUseContext sets toolUseContext from real context', () => {
    const mockCtx = makeMockToolUseContext()
    const ctx = ensureRuntimeContextFromToolUseContext(mockCtx)

    // The critical fix: toolUseContext must be the real context, not null
    expect(ctx.toolUseContext).toBe(mockCtx)
    expect(ctx.toolUseContext).not.toBeNull()
  })

  test('ensureRuntimeContextFromToolUseContext normalizes messages to a real array', () => {
    // Simulate a non-array messages value (e.g. reactive proxy)
    const mockCtx = makeMockToolUseContext()
    mockCtx.messages = 'not-an-array' as any
    const ctx = ensureRuntimeContextFromToolUseContext(mockCtx)

    expect(Array.isArray(ctx.messages)).toBe(true)
    expect(ctx.messages).toEqual([])
  })

  test('ensureRuntimeContextFromToolUseContext handles missing messages and stores []', () => {
    const mockCtx = makeMockToolUseContext()
    mockCtx.messages = undefined as any
    const ctx = ensureRuntimeContextFromToolUseContext(mockCtx)

    expect(Array.isArray(ctx.messages)).toBe(true)
    expect(ctx.messages).toEqual([])
  })

  test('ensureRuntimeContextFromToolUseContext is a no-op when context already set', () => {
    const existing: RuntimeContext = {
      cwd: '/existing',
      sessionId: 'session-123',
      parentSessionId: null,
      model: 'test-model',
      baseUrl: 'http://localhost',
      evaluatorModel: 'test-model',
      messages: [],
      toolUseContext: null,
      canUseTool: null,
      abortController: new AbortController(),
      parentTaskId: null,
    }
    setRuntimeContext(existing)

    const mockCtx = makeMockToolUseContext()
    const ctx = ensureRuntimeContextFromToolUseContext(mockCtx, '/test/cwd')

    // Should return the existing context, not create a new one
    expect(ctx).toBe(existing)
    expect(ctx.cwd).toBe('/existing')
  })

  test('workflows run no longer returns "no active runtime context" when bridge is applied', async () => {
    // Simulate the real REPL path: bridge ensures RuntimeContext before call
    const mockCtx = makeMockToolUseContext()
    ensureRuntimeContextFromToolUseContext(mockCtx)

    // Now load and call /workflows run nonexistent
    const cmd = (await import('../src/commands/workflows/index.js')).default
    const loaded = await cmd.load()
    const result = await loaded.call('run nonexistent-workflow', {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      // Should NOT say "no active runtime context" — should say "Workflow not found"
      expect(result.value).not.toContain('no active runtime context')
      expect(result.value).toContain('Workflow not found')
    }
  })

  test('fork command can access RuntimeContext after bridge', async () => {
    const mockCtx = makeMockToolUseContext()
    ensureRuntimeContextFromToolUseContext(mockCtx)

    const cmd = (await import('../src/commands/fork/index.js')).default
    const loaded = await cmd.load()
    const result = await loaded.call('test directive', {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      // With RuntimeContext, fork should say "running" not "queued"
      expect(result.value).toContain('Fork task created')
    }
  })
})

/**
 * Regression tests for runOneTurn message normalization.
 *
 * runOneTurn must defensively normalize messages to a real array before
 * spreading. If messages is not iterable (e.g. a non-array value from a
 * malformed context), it must default to [] rather than throwing
 * "Spread syntax requires ...iterable[Symbol.iterator] to be a function".
 */
describe('runOneTurn message normalization', () => {
  beforeEach(() => {
    setRuntimeContext(null)
    resetLocalTaskManager()
  })

  afterEach(() => {
    setRuntimeContext(null)
  })

  test('runOneTurn with mockQueryFn normalizes non-array messages', async () => {
    const { runOneTurn } = await import('../src/services/runOneTurn.js')

    // Pass a non-array messages value to verify normalization
    const result = await runOneTurn({
      prompt: 'test',
      messages: 'not-an-array' as any,
      mockQueryFn: async () => 'mock response',
    })

    expect(result.success).toBe(true)
    expect(result.assistantText).toBe('mock response')
    expect(Array.isArray(result.updatedMessages)).toBe(true)
  })

  test('runOneTurn with mockQueryFn normalizes undefined messages', async () => {
    const { runOneTurn } = await import('../src/services/runOneTurn.js')

    const result = await runOneTurn({
      prompt: 'test',
      messages: undefined as any,
      mockQueryFn: async () => 'mock response',
    })

    expect(result.success).toBe(true)
    expect(result.assistantText).toBe('mock response')
    expect(Array.isArray(result.updatedMessages)).toBe(true)
    expect(result.updatedMessages.length).toBe(2) // user + assistant
  })

  test('runOneTurn does not throw "Spread syntax requires" with bridged context', async () => {
    // Simulate the real REPL path: bridge sets up RuntimeContext,
    // then runOneTurn is called with the bridged context.
    const mockCtx = makeMockToolUseContext({ messages: [] })
    ensureRuntimeContextFromToolUseContext(mockCtx)

    const { runOneTurn } = await import('../src/services/runOneTurn.js')
    const { getRuntimeContext } = await import('../src/services/runtimeContext.js')

    const result = await runOneTurn({
      prompt: 'test prompt',
      runtimeContext: getRuntimeContext(),
      mockQueryFn: async () => 'mock response',
    })

    // Should succeed, not throw "Spread syntax requires ..."
    expect(result.success).toBe(true)
    expect(result.error).toBeNull()
    expect(result.assistantText).toBe('mock response')
  })
})

/**
 * Regression tests for workflow markdown parsing.
 * The smoke.md file has:
 *   ## Step: inspect
 *   ## Step: test-plan
 * The parser must find 2 steps, not 1.
 */
describe('workflow markdown parsing', () => {
  test('parseWorkflowMarkdown finds 2 steps from ## Step: headers', async () => {
    // Import the workflows module to access the parser indirectly
    // We test by creating a temp workflow file and calling /workflows show
    const { resetLocalTaskManager } = await import('../src/services/localTaskManager/index.js')
    resetLocalTaskManager()

    // Create a temp .claude/workflows dir with a test workflow
    const fs = await import('node:fs')
    const path = await import('node:path')
    const os = await import('node:os')

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-test-'))
    const wfDir = path.join(tmpDir, '.claude', 'workflows')
    fs.mkdirSync(wfDir, { recursive: true })

    const smokeMd = `description: Simple smoke validation workflow

## Step: inspect
List the repository structure and summarize what this project contains. Do not modify files.

## Step: test-plan
Suggest safe validation commands for this project. Do not run them.
`
    fs.writeFileSync(path.join(wfDir, 'smoke.md'), smokeMd)

    // Change to tmp dir so discoverWorkflows finds it
    const origCwd = process.cwd()
    process.chdir(tmpDir)
    try {
      const cmd = (await import('../src/commands/workflows/index.js')).default
      const loaded = await cmd.load()
      const result = await loaded.call('show smoke', {} as any)

      expect(result.type).toBe('text')
      if (result.type === 'text') {
        // Should show 2 steps
        expect(result.value).toContain('Steps: 2')
        expect(result.value).toContain('inspect')
        expect(result.value).toContain('test-plan')
      }
    } finally {
      process.chdir(origCwd)
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})
