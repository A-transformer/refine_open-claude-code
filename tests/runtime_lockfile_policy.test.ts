import { describe, test, expect } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'

describe('runtime lockfile policy', () => {
  test('run/bun.lock exists and is not in .gitignore', () => {
    const lockPath = path.join(import.meta.dir, '..', 'run', 'bun.lock')
    expect(fs.existsSync(lockPath)).toBe(true)

    const gitignore = fs.readFileSync(
      path.join(import.meta.dir, '..', '.gitignore'),
      'utf8',
    )
    // bun.lock should NOT be ignored
    expect(gitignore).not.toContain('bun.lock')
    // But node_modules should be
    expect(gitignore).toContain('node_modules/')
  })

  test('run/node_modules is gitignored', () => {
    const gitignore = fs.readFileSync(
      path.join(import.meta.dir, '..', '.gitignore'),
      'utf8',
    )
    expect(gitignore).toContain('run/node_modules/')
    expect(gitignore).toContain('node_modules/')
  })

  test('run/package.json exists', () => {
    const pkgPath = path.join(import.meta.dir, '..', 'run', 'package.json')
    expect(fs.existsSync(pkgPath)).toBe(true)
  })

  test('.env files are gitignored', () => {
    const gitignore = fs.readFileSync(
      path.join(import.meta.dir, '..', '.gitignore'),
      'utf8',
    )
    expect(gitignore).toContain('.env')
    expect(gitignore).toContain('.env.*')
  })

  test('run/bun.lock contains lock metadata', () => {
    const lockPath = path.join(import.meta.dir, '..', 'run', 'bun.lock')
    const content = fs.readFileSync(lockPath, 'utf8')
    // bun.lock is JSON with a "lockfileVersion" key
    expect(content).toContain('lockfileVersion')
  })
})
