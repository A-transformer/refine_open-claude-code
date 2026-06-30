import { describe, test, expect } from 'bun:test'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const repoRoot = path.join(import.meta.dir, '..')

function expectGitPathUntracked(relativePath: string) {
  const result = spawnSync('git', ['ls-files', '--', relativePath], {
    cwd: repoRoot,
    encoding: 'utf8',
  })

  expect(result.status).toBe(0)
  expect(result.stdout.trim()).toBe('')
}

describe('runtime workspace', () => {
  test('node_modules is not tracked in source tree', () => {
    expectGitPathUntracked('node_modules')
  })

  test('run/work is not tracked in source tree', () => {
    expectGitPathUntracked('run/work')
  })

  test('run/dist is not tracked in source tree', () => {
    expectGitPathUntracked('run/dist')
  })

  test('.gitignore covers node_modules and run/work', () => {
    const gitignore = fs.readFileSync(
      path.join(repoRoot, '.gitignore'),
      'utf8',
    )
    expect(gitignore).toContain('node_modules/')
    expect(gitignore).toContain('run/work/')
    expect(gitignore).toContain('run/node_modules/')
    expect(gitignore).toContain('.env')
    expect(gitignore).toContain('*.key')
    expect(gitignore).toContain('*.pem')
  })
})
