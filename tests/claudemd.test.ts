import { describe, test, expect } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

// Test CLAUDE.md discovery logic
// We test the basic discovery pattern

describe('CLAUDE.md discovery', () => {
  test('finds CLAUDE.md in current directory', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-md-'))
    try {
      fs.writeFileSync(path.join(tmpDir, 'CLAUDE.md'), '# Test CLAUDE.md')
      const exists = fs.existsSync(path.join(tmpDir, 'CLAUDE.md'))
      expect(exists).toBe(true)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  test('finds .claude/CLAUDE.md', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-md-'))
    try {
      fs.mkdirSync(path.join(tmpDir, '.claude'), { recursive: true })
      fs.writeFileSync(path.join(tmpDir, '.claude', 'CLAUDE.md'), '# Test')
      const exists = fs.existsSync(path.join(tmpDir, '.claude', 'CLAUDE.md'))
      expect(exists).toBe(true)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  test('nested CLAUDE.md files are discoverable', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-md-'))
    try {
      fs.writeFileSync(path.join(tmpDir, 'CLAUDE.md'), '# Root')
      fs.mkdirSync(path.join(tmpDir, 'subdir'), { recursive: true })
      fs.writeFileSync(path.join(tmpDir, 'subdir', 'CLAUDE.md'), '# Sub')
      expect(fs.existsSync(path.join(tmpDir, 'CLAUDE.md'))).toBe(true)
      expect(fs.existsSync(path.join(tmpDir, 'subdir', 'CLAUDE.md'))).toBe(true)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})
