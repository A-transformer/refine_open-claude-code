import { describe, test, expect, beforeEach } from 'bun:test'
import {
  resetLocalTaskManager,
  getLocalTaskManager,
} from '../src/services/localTaskManager/index.js'
import {
  resetLocalEventLog,
  getLocalEventLog,
  EventType,
} from '../src/services/localEventLog/index.js'
import { resetLoopState } from '../src/commands/loop/loop.js'
import { resetGoalState } from '../src/commands/goal/goal.js'

describe('Local Tasks v0.2 — event log tail', () => {
  beforeEach(() => {
    resetLocalTaskManager()
    resetLocalEventLog()
    resetLoopState()
    resetGoalState()
  })

  test('event log tail appears in /local-tasks view', async () => {
    const mgr = getLocalTaskManager()
    const eventLog = getLocalEventLog()

    const task = mgr.createTask({
      type: 'loop',
      title: 'Event log test',
      prompt: 'test',
    })

    eventLog.append({ type: EventType.TASK_CREATED, taskId: task.id, taskType: 'loop' })
    eventLog.append({ type: EventType.LOOP_ITERATION_STARTED, taskId: task.id, taskType: 'loop', iteration: 0 })
    eventLog.append({ type: EventType.LOOP_ITERATION_COMPLETED, taskId: task.id, taskType: 'loop', iteration: 0, summary: 'done' })

    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call(`view ${task.id}`, {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Event Log')
      expect(result.value).toContain(EventType.TASK_CREATED)
      expect(result.value).toContain(EventType.LOOP_ITERATION_STARTED)
      expect(result.value).toContain(EventType.LOOP_ITERATION_COMPLETED)
    }
  })

  test('event log shows no events when none exist', async () => {
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({
      type: 'goal',
      title: 'No events task',
      prompt: 'test',
    })

    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call(`view ${task.id}`, {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      // Should not contain Event Log section
      expect(result.value).not.toContain('Event Log')
    }
  })
})

describe('Local Tasks v0.2 — partial ID lookup', () => {
  beforeEach(() => {
    resetLocalTaskManager()
    resetLocalEventLog()
  })

  test('partial task ID lookup works with 8-char prefix', async () => {
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({
      type: 'loop',
      title: 'Partial ID test',
      prompt: 'test',
    })

    const partialId = task.id.slice(0, 8)
    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call(`view ${partialId}`, {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain(task.id)
      expect(result.value).toContain('Partial ID test')
    }
  })

  test('partial task ID lookup works with full UUID', async () => {
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({
      type: 'goal',
      title: 'Full ID test',
      prompt: 'test',
    })

    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call(`view ${task.id}`, {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain(task.id)
      expect(result.value).toContain('Full ID test')
    }
  })

  test('non-existent partial ID returns not found', async () => {
    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call('view 00000000', {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('not found')
    }
  })
})

describe('Local Tasks v0.2 — no secret leakage', () => {
  beforeEach(() => {
    resetLocalTaskManager()
    resetLocalEventLog()
  })

  test('event log does not leak secrets in /local-tasks view', async () => {
    const mgr = getLocalTaskManager()
    const eventLog = getLocalEventLog()

    const task = mgr.createTask({
      type: 'loop',
      title: 'Secret leak test',
      prompt: 'test',
    })

    // Write an event with a "secret" in the summary
    eventLog.append({
      type: EventType.TASK_CREATED,
      taskId: task.id,
      taskType: 'loop',
      summary: 'task with sk-supersecretkey123456 in it',
    })

    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call(`view ${task.id}`, {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).not.toContain('sk-supersecretkey123456')
      expect(result.value).not.toContain('supersecretkey')
      expect(result.value).toContain('[REDACTED]')
    }
  })

  test('event log does not store token values', async () => {
    const eventLog = getLocalEventLog()

    eventLog.append({
      type: EventType.TASK_CREATED,
      taskId: 'test-id',
      taskType: 'loop',
      metadata: {
        token: 'Bearer sk-secret-bearer-token-12345',
        password: 'my-secret-password',
      },
    })

    const events = eventLog.readAllEvents(10)
    const eventStr = JSON.stringify(events)
    expect(eventStr).not.toContain('sk-secret-bearer-token-12345')
    expect(eventStr).not.toContain('my-secret-password')
    expect(eventStr).toContain('[REDACTED]')
  })
})

describe('Local Tasks v0.2 — active tasks shows loop tasks', () => {
  beforeEach(() => {
    resetLocalTaskManager()
    resetLocalEventLog()
    resetLoopState()
  })

  test('/local-tasks active shows running/queued/waiting tasks', async () => {
    const mgr = getLocalTaskManager()
    mgr.createTask({ type: 'loop', title: 'Running loop', prompt: 'a' })
    mgr.createTask({ type: 'workflow', title: 'Queued workflow', prompt: 'b' })
    mgr.createTask({ type: 'goal', title: 'Completed goal', prompt: 'c' })

    // Set statuses
    const tasks = mgr.listTasks()
    mgr.updateTask(tasks[0].id, t => ({ ...t, status: 'running' }))
    mgr.updateTask(tasks[1].id, t => ({ ...t, status: 'queued' }))
    mgr.updateTask(tasks[2].id, t => ({ ...t, status: 'completed' }))

    const mod = await import('../src/commands/local-tasks/local-tasks.js')
    const result = await mod.default.call('active', {} as any)

    expect(result.type).toBe('text')
    if (result.type === 'text') {
      expect(result.value).toContain('Running loop')
      expect(result.value).toContain('Queued workflow')
      expect(result.value).not.toContain('Completed goal')
    }
  })
})
