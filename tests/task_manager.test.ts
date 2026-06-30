import { describe, test, expect, beforeEach } from 'bun:test'
import {
  getLocalTaskManager,
  resetLocalTaskManager,
  type LocalTask,
} from '../src/services/localTaskManager/index.js'

describe('LocalTaskManager', () => {
  beforeEach(() => {
    resetLocalTaskManager()
  })

  test('createTask creates a task with defaults', () => {
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({
      type: 'loop',
      title: 'Test task',
      prompt: 'Do something',
    })
    expect(task.id).toBeTruthy()
    expect(task.type).toBe('loop')
    expect(task.title).toBe('Test task')
    expect(task.status).toBe('queued')
    expect(task.iterationCount).toBe(0)
    expect(task.maxIterations).toBe(10)
    expect(task.cancelRequested).toBe(false)
  })

  test('createTask accepts custom limits', () => {
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({
      type: 'goal',
      title: 'Test',
      prompt: 'test',
      maxIterations: 3,
      maxRuntimeMs: 60000,
    })
    expect(task.maxIterations).toBe(3)
    expect(task.maxRuntimeMs).toBe(60000)
  })

  test('getTask returns task by id', () => {
    const mgr = getLocalTaskManager()
    const created = mgr.createTask({
      type: 'fork',
      title: 'Test',
      prompt: 'test',
    })
    const fetched = mgr.getTask(created.id)
    expect(fetched).not.toBeNull()
    expect(fetched!.id).toBe(created.id)
  })

  test('getTask returns null for unknown id', () => {
    const mgr = getLocalTaskManager()
    expect(mgr.getTask('nonexistent')).toBeNull()
  })

  test('updateTask modifies task', () => {
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({
      type: 'loop',
      title: 'Test',
      prompt: 'test',
    })
    const updated = mgr.updateTask(task.id, t => ({
      ...t,
      status: 'running',
      iterationCount: 5,
    }))
    expect(updated).not.toBeNull()
    expect(updated!.status).toBe('running')
    expect(updated!.iterationCount).toBe(5)
  })

  test('listTasks returns all tasks', () => {
    const mgr = getLocalTaskManager()
    mgr.createTask({ type: 'loop', title: 'A', prompt: 'a' })
    mgr.createTask({ type: 'goal', title: 'B', prompt: 'b' })
    const all = mgr.listTasks()
    expect(all).toHaveLength(2)
  })

  test('listTasks filters by type', () => {
    const mgr = getLocalTaskManager()
    mgr.createTask({ type: 'loop', title: 'A', prompt: 'a' })
    mgr.createTask({ type: 'goal', title: 'B', prompt: 'b' })
    mgr.createTask({ type: 'fork', title: 'C', prompt: 'c' })
    const loops = mgr.listTasks({ type: 'loop' })
    expect(loops).toHaveLength(1)
    expect(loops[0].type).toBe('loop')
  })

  test('listActiveTasks returns only active', () => {
    const mgr = getLocalTaskManager()
    const t1 = mgr.createTask({ type: 'loop', title: 'A', prompt: 'a' })
    mgr.createTask({ type: 'goal', title: 'B', prompt: 'b' })
    mgr.updateTask(t1.id, t => ({ ...t, status: 'completed' }))
    const active = mgr.listActiveTasks()
    expect(active).toHaveLength(1)
    expect(active[0].status).not.toBe('completed')
  })

  test('cancelTask cancels active task', () => {
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({ type: 'loop', title: 'Test', prompt: 'test' })
    expect(mgr.cancelTask(task.id)).toBe(true)
    const cancelled = mgr.getTask(task.id)
    expect(cancelled!.cancelRequested).toBe(true)
    expect(cancelled!.status).toBe('cancelled')
  })

  test('cancelTask returns false for completed task', () => {
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({ type: 'loop', title: 'Test', prompt: 'test' })
    mgr.updateTask(task.id, t => ({ ...t, status: 'completed' }))
    expect(mgr.cancelTask(task.id)).toBe(false)
  })

  test('checkSafeguards detects max iterations', () => {
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({
      type: 'loop',
      title: 'Test',
      prompt: 'test',
      maxIterations: 3,
    })
    mgr.updateTask(task.id, t => ({ ...t, iterationCount: 3 }))
    const updated = mgr.getTask(task.id)!
    const guard = mgr.checkSafeguards(updated)
    expect(guard.ok).toBe(false)
    expect(guard.reason).toContain('Max iterations')
  })

  test('checkSafeguards detects max runtime', () => {
    const mgr = getLocalTaskManager()
    const task = mgr.createTask({
      type: 'loop',
      title: 'Test',
      prompt: 'test',
      maxRuntimeMs: 1000,
    })
    // Task was created with createdAt in the past
    mgr.updateTask(task.id, t => ({ ...t, createdAt: Date.now() - 2000 }))
    const updated = mgr.getTask(task.id)!
    const guard = mgr.checkSafeguards(updated)
    expect(guard.ok).toBe(false)
    expect(guard.reason).toContain('Max runtime')
  })

  test('formatTasksForDisplay shows all tasks', () => {
    const mgr = getLocalTaskManager()
    mgr.createTask({ type: 'loop', title: 'Task A', prompt: 'a' })
    mgr.createTask({ type: 'goal', title: 'Task B', prompt: 'b' })
    const display = mgr.formatTasksForDisplay()
    expect(display).toContain('Task A')
    expect(display).toContain('Task B')
  })

  test('getStatusSummary returns empty when no active tasks', () => {
    const mgr = getLocalTaskManager()
    expect(mgr.getStatusSummary()).toBe('')
  })

  test('getStatusSummary returns summary with active tasks', () => {
    const mgr = getLocalTaskManager()
    mgr.createTask({ type: 'loop', title: 'Active task', prompt: 'a' })
    const summary = mgr.getStatusSummary()
    expect(summary).toContain('Active tasks: 1')
    expect(summary).toContain('Active task')
  })

  test('clearCompletedTasks removes finished tasks', () => {
    const mgr = getLocalTaskManager()
    const t1 = mgr.createTask({ type: 'loop', title: 'A', prompt: 'a' })
    mgr.createTask({ type: 'goal', title: 'B', prompt: 'b' })
    mgr.updateTask(t1.id, t => ({ ...t, status: 'completed' }))
    mgr.clearCompletedTasks()
    const remaining = mgr.listTasks()
    expect(remaining).toHaveLength(1)
    expect(remaining[0].title).toBe('B')
  })
})
