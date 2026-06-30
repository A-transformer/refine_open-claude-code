import { describe, test, expect } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'

describe('runtime workspace', () => {
  test('node_modules is not present in source tree', () => {
    const nodeModulesPath = path.join(import.meta.dir, '..', 'node_modules')
    expect(fs.existsSync(nodeModulesPath)).toBe(false)
  })

  test('run/work is not present', () => {
    const workPath = path.join(import.meta.dir, '..', 'run', 'work')
    expect(fs.existsSync(workPath)).toBe(false)
  })

  test('run/dist is not present', () => {
    const distPath = path.join(import.meta.dir, '..', 'run', 'dist')
    expect(fs.existsSync(distPath)).toBe(false)
  })

  test('.gitignore covers node_modules and run/work', () => {
    const gitignore = fs.readFileSync(
      path.join(import.meta.dir, '..', '.gitignore'),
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
