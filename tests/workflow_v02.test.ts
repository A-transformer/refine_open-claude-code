import { describe, test, expect, beforeEach, afterEach } from 'bun:test'
import {
  parseWorkflowMarkdown,
  discoverWorkflows,
  type WorkflowDef,
} from '../src/commands/workflows/workflows.js'
import { resetLocalTaskManager, getLocalTaskManager } from '../src/services/localTaskManager/index.js'
import { resetLocalEventLog } from '../src/services/localEventLog/index.js'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

describe('Workflow Engine v0.2 — parser', () => {
  test('parser reads description and 3 steps', () => {
    const md = `description: Test workflow
stop_on_failure: true

## Step: inspect
Look at the project structure.

## Step: test-plan
Plan the tests.

## Step: verify
Run verification.
`
    const wf = parseWorkflowMarkdown(md, 'test')
    expect(wf.description).toBe('Test workflow')
    expect(wf.stopOnFailure).toBe(true)
    expect(wf.steps).toHaveLength(3)
    expect(wf.steps[0].name).toBe('inspect')
    expect(wf.steps[1].name).toBe('test-plan')
    expect(wf.steps[2].name).toBe('verify')
  })

  test('parser handles step attributes', () => {
    const md = `description: Test
## Step: inspect
type: shell
depends_on: setup
continue_on_error: true
timeout_seconds: 300
Run the inspection.
`
    const wf = parseWorkflowMarkdown(md, 'test')
    expect(wf.steps[0].type).toBe('shell')
    expect(wf.steps[0].dependsOn).toBe('setup')
    expect(wf.steps[0].continueOnError).toBe(true)
    expect(wf.steps[0].timeoutSeconds).toBe(300)
  })

  test('parser reads frontmatter', () => {
    const md = `---
description: Frontmatter workflow
stop_on_failure: false
max_runtime_seconds: 600
concurrency: 2
---

## Step: step1
Do something.
`
    const wf = parseWorkflowMarkdown(md, 'test')
    expect(wf.description).toBe('Frontmatter workflow')
    expect(wf.stopOnFailure).toBe(false)
    expect(wf.maxRuntimeSeconds).toBe(600)
    expect(wf.concurrency).toBe(2)
  })

  test('parser handles check and manual types', () => {
    const md = `description: Test
## Step: verify
type: check
Verify the results.

## Step: manual-step
type: manual
Do this manually.
`
    const wf = parseWorkflowMarkdown(md, 'test')
    expect(wf.steps[0].type).toBe('check')
    expect(wf.steps[1].type).toBe('manual')
  })

  test('parser defaults stop_on_failure to true', () => {
    const md = `description: Test
## Step: step1
Do something.
`
    const wf = parseWorkflowMarkdown(md, 'test')
    expect(wf.stopOnFailure).toBe(true)
  })

  test('parser defaults concurrency to 1', () => {
    const md = `description: Test
## Step: step1
Do something.
`
    const wf = parseWorkflowMarkdown(md, 'test')
    expect(wf.concurrency).toBe(1)
  })
})

describe('Workflow Engine v0.2 — show command', () => {
  beforeEach(() => {
    resetLocalTaskManager()
    resetLocalEventLog()
  })

  test('/workflows show displays step attributes', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-show-'))
    const wfDir = path.join(tmpDir, '.claude', 'workflows')
    fs.mkdirSync(wfDir, { recursive: true })

    const md = `description: Show test
stop_on_failure: false
## Step: inspect
type: shell
depends_on: setup
continue_on_error: true
timeout_seconds: 120
Inspect the code.
`
    fs.writeFileSync(path.join(wfDir, 'show-test.md'), md)

    const origCwd = process.cwd()
    process.chdir(tmpDir)
    try {
      const cmd = (await import('../src/commands/workflows/index.js')).default
      const loaded = await cmd.load()
      const result = await loaded.call('show show-test', {} as any)

      expect(result.type).toBe('text')
      if (result.type === 'text') {
        expect(result.value).toContain('Stop on failure: false')
        expect(result.value).toContain('depends_on: setup')
        expect(result.value).toContain('continue_on_error: true')
        expect(result.value).toContain('timeout_seconds: 120')
      }
    } finally {
      process.chdir(origCwd)
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})

describe('Workflow Engine v0.2 — list command', () => {
  beforeEach(() => {
    resetLocalTaskManager()
    resetLocalEventLog()
  })

  test('/workflows list shows stop_on_failure and resume command', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-list-'))
    const wfDir = path.join(tmpDir, '.claude', 'workflows')
    fs.mkdirSync(wfDir, { recursive: true })

    const md = `description: List test
## Step: step1
Do something.
`
    fs.writeFileSync(path.join(wfDir, 'list-test.md'), md)

    const origCwd = process.cwd()
    process.chdir(tmpDir)
    try {
      const cmd = (await import('../src/commands/workflows/index.js')).default
      const loaded = await cmd.load()
      const result = await loaded.call('list', {} as any)

      expect(result.type).toBe('text')
      if (result.type === 'text') {
        expect(result.value).toContain('stop_on_failure')
        expect(result.value).toContain('/workflows resume')
        expect(result.value).toContain('/workflows view')
      }
    } finally {
      process.chdir(origCwd)
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})

describe('Workflow Engine v0.2 — resume stub', () => {
  beforeEach(() => {
    resetLocalTaskManager()
    resetLocalEventLog()
  })

  test('/workflows resume with non-existent task returns error', async () => {
    const cmd = (await import('../src/commands/workflows/index.js')).default
    const loaded = await cmd.load()
    const result = await loaded.call('resume nonexistent-id', {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('not found')
    }
  })

  test('/workflows resume with non-workflow task returns error', async () => {
    resetLocalTaskManager()
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({ type: 'loop', title: 'Not a workflow', prompt: 'test' })

    const cmd = (await import('../src/commands/workflows/index.js')).default
    const loaded = await cmd.load()
    const result = await loaded.call(`resume ${task.id.slice(0, 8)}`, {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('not a workflow task')
    }
  })

  test('/workflows view with non-existent task returns error', async () => {
    const cmd = (await import('../src/commands/workflows/index.js')).default
    const loaded = await cmd.load()
    const result = await loaded.call('view nonexistent-id', {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('not found')
    }
  })
})

describe('Workflow Engine v0.2 — local-tasks view integration', () => {
  beforeEach(() => {
    resetLocalTaskManager()
    resetLocalEventLog()
  })

  test('/local-tasks view shows workflow step detail', async () => {
    resetLocalTaskManager()
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({
      type: 'workflow',
      title: 'Test workflow',
      prompt: 'test',
      metadata: {
        workflowName: 'test-wf',
        stepResults: [
          { name: 'step1', status: 'completed', startedAt: 1000, completedAt: 2000, outputSummary: 'Done', error: null },
          { name: 'step2', status: 'failed', startedAt: 2000, completedAt: 3000, outputSummary: null, error: 'Something went wrong' },
          { name: 'step3', status: 'pending', startedAt: null, completedAt: null, outputSummary: null, error: null },
        ],
      },
    })

    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call(`view ${task.id}`, {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Steps (3):')
      expect(result.value).toContain('step1')
      expect(result.value).toContain('completed')
      expect(result.value).toContain('step2')
      expect(result.value).toContain('failed')
      expect(result.value).toContain('Something went wrong')
      expect(result.value).toContain('step3')
      expect(result.value).toContain('pending')
    }
  })

  test('/local-tasks view shows event log tail', async () => {
    resetLocalTaskManager()
    resetLocalEventLog()
    const mgr = getLocalTaskManager()

    const task = mgr.createTask({
      type: 'loop',
      title: 'Test task',
      prompt: 'test',
    })

    // Write some events
    const { getLocalEventLog, EventType } = await import('../src/services/localEventLog/index.js')
    const eventLog = getLocalEventLog()
    eventLog.append({ type: EventType.TASK_CREATED, taskId: task.id, taskType: 'loop' })
    eventLog.append({ type: EventType.TASK_STARTED, taskId: task.id, taskType: 'loop', status: 'running' })
    eventLog.append({ type: EventType.TASK_COMPLETED, taskId: task.id, taskType: 'loop', summary: 'done' })

    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call(`view ${task.id}`, {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Event Log')
      expect(result.value).toContain(EventType.TASK_CREATED)
      expect(result.value).toContain(EventType.TASK_STARTED)
      expect(result.value).toContain(EventType.TASK_COMPLETED)
    }
  })
})

describe('Workflow Engine v0.2 — sample workflow', () => {
  test('sample workflow file exists and parses correctly', () => {
    const samplePath = path.join(__dirname, '..', 'docs', 'examples', 'workflows', 'local-smoke.md')
    expect(fs.existsSync(samplePath)).toBe(true)

    const content = fs.readFileSync(samplePath, 'utf8')
    const wf = parseWorkflowMarkdown(content, 'local-smoke')

    expect(wf.description).toContain('smoke')
    expect(wf.steps.length).toBe(3)
    expect(wf.steps[0].name).toBe('inspect')
    expect(wf.steps[1].name).toBe('test-plan')
    expect(wf.steps[2].name).toBe('verify')
    expect(wf.steps[1].type).toBe('check')
    expect(wf.steps[2].dependsOn).toBe('test-plan')
  })
})
