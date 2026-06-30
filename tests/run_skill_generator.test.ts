import { describe, test, expect, beforeEach, afterEach } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {
  detectProjectInfo,
  generateSkillMarkdown,
} from '../src/commands/run-skill-generator/run-skill-generator.js'

describe('detectProjectInfo', () => {
  let tmpDir: string

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rsg-test-'))
  })

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  test('detects Node/Bun project from package.json', () => {
    fs.writeFileSync(
      path.join(tmpDir, 'package.json'),
      JSON.stringify({
        name: 'test-project',
        scripts: { dev: 'bun run dev', test: 'bun test' },
      }),
    )
    const info = detectProjectInfo(tmpDir)
    expect(info).not.toBeNull()
    expect(info!.type).toBe('node')
    expect(info!.name).toBe('test-project')
    expect(info!.runCommand).toBe('bun run dev')
    expect(info!.testCommand).toBe('bun test')
  })

  test('detects Makefile project', () => {
    fs.writeFileSync(
      path.join(tmpDir, 'Makefile'),
      'run:\n\techo running\n\ntest:\n\techo testing\n',
    )
    const info = detectProjectInfo(tmpDir)
    expect(info).not.toBeNull()
    expect(info!.type).toBe('make')
    expect(info!.runCommand).toBe('make run')
    expect(info!.testCommand).toBe('make test')
  })

  test('detects Python project from pyproject.toml', () => {
    fs.writeFileSync(
      path.join(tmpDir, 'pyproject.toml'),
      '[project]\nname = "test"\n',
    )
    const info = detectProjectInfo(tmpDir)
    expect(info).not.toBeNull()
    expect(info!.type).toBe('python')
  })

  test('detects Rust project from Cargo.toml', () => {
    fs.writeFileSync(
      path.join(tmpDir, 'Cargo.toml'),
      '[package]\nname = "test"\n',
    )
    const info = detectProjectInfo(tmpDir)
    expect(info).not.toBeNull()
    expect(info!.type).toBe('rust')
    expect(info!.runCommand).toBe('cargo run')
  })

  test('detects Go project from go.mod', () => {
    fs.writeFileSync(
      path.join(tmpDir, 'go.mod'),
      'module test\n\ngo 1.21\n',
    )
    const info = detectProjectInfo(tmpDir)
    expect(info).not.toBeNull()
    expect(info!.type).toBe('go')
  })

  test('detects Docker project from docker-compose.yml', () => {
    fs.writeFileSync(
      path.join(tmpDir, 'docker-compose.yml'),
      'services:\n  app:\n    image: test\n',
    )
    const info = detectProjectInfo(tmpDir)
    expect(info).not.toBeNull()
    expect(info!.type).toBe('docker')
  })

  test('returns null for unknown project type', () => {
    const info = detectProjectInfo(tmpDir)
    expect(info).toBeNull()
  })
})

describe('generateSkillMarkdown', () => {
  test('generates valid markdown with frontmatter', () => {
    const md = generateSkillMarkdown({
      name: 'test-project',
      type: 'node',
      runCommand: 'bun run dev',
      buildCommand: 'bun run build',
      testCommand: 'bun test',
      lintCommand: 'bun run lint',
      dependencies: [],
    })
    expect(md).toContain('---')
    expect(md).toContain('description:')
    expect(md).toContain('allowed-tools:')
    expect(md).toContain('bun run dev')
    expect(md).toContain('bun test')
    expect(md).toContain('bun run lint')
  })

  test('does not include actual secret values', () => {
    const md = generateSkillMarkdown({
      name: 'test',
      type: 'node',
      runCommand: 'npm start',
      buildCommand: null,
      testCommand: null,
      lintCommand: null,
      dependencies: [],
    })
    // The skill should mention not to include secrets, but not contain any actual secret values
    expect(md).not.toContain('password=')
    expect(md).not.toContain('api_key=')
    expect(md).not.toContain('sk-')
    expect(md).not.toContain('Bearer ')
    // Should include guidance about not including secrets
    expect(md.toLowerCase()).toContain('secret')
  })
})
