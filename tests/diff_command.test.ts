import { describe, test, expect, beforeEach, afterEach } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execSync } from 'node:child_process'

describe('/diff command', () => {
  let tmpDir: string
  let origCwd: string

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'diff-test-'))
    origCwd = process.cwd()
    process.chdir(tmpDir)
    // Initialize a git repo
    execSync('git init', { cwd: tmpDir })
    execSync('git config user.email test@test.com', { cwd: tmpDir })
    execSync('git config user.name Test', { cwd: tmpDir })
  })

  afterEach(() => {
    process.chdir(origCwd)
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  test('git diff works on temporary repo', () => {
    // Create a file and commit
    fs.writeFileSync(path.join(tmpDir, 'file.txt'), 'initial content')
    execSync('git add file.txt', { cwd: tmpDir })
    execSync('git commit -m "initial"', { cwd: tmpDir })

    // Modify the file
    fs.writeFileSync(path.join(tmpDir, 'file.txt'), 'modified content')

    // Check diff
    const diff = execSync('git diff --stat', { cwd: tmpDir, encoding: 'utf8' })
    expect(diff).toContain('file.txt')
  })

  test('git diff shows untracked files with --stat', () => {
    fs.writeFileSync(path.join(tmpDir, 'file.txt'), 'initial')
    execSync('git add file.txt', { cwd: tmpDir })
    execSync('git commit -m "initial"', { cwd: tmpDir })

    fs.writeFileSync(path.join(tmpDir, 'new.txt'), 'new file')
    const status = execSync('git status --short', {
      cwd: tmpDir,
      encoding: 'utf8',
    })
    expect(status).toContain('new.txt')
  })
})
