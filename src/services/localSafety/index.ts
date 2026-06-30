// Local Safety: Git dirty detection, path safety, environment safety.
// Clean-room implementation — no cloud dependencies.

import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'

/**
 * Check if the current directory is inside a git repository.
 */
export function isGitRepo(cwd?: string): boolean {
  const base = cwd ?? process.cwd()
  try {
    execSync('git rev-parse --is-inside-work-tree', {
      cwd: base,
      stdio: 'pipe',
      timeout: 5000,
    })
    return true
  } catch {
    return false
  }
}

/**
 * Check if the git worktree has uncommitted changes.
 * Returns { dirty: boolean, summary: string }.
 */
export function checkGitDirty(cwd?: string): { dirty: boolean; summary: string } {
  const base = cwd ?? process.cwd()
  if (!isGitRepo(base)) {
    return { dirty: false, summary: 'not a git repo' }
  }
  try {
    const status = execSync('git status --porcelain', {
      cwd: base,
      stdio: 'pipe',
      timeout: 5000,
    }).toString().trim()

    if (!status) {
      return { dirty: false, summary: 'clean' }
    }

    const lines = status.split('\n').filter(Boolean)
    const modified = lines.filter(l => l.startsWith(' M') || l.startsWith('M')).length
    const untracked = lines.filter(l => l.startsWith('??')).length
    const staged = lines.filter(l => l.startsWith('A') || l.startsWith('M ') || l.startsWith('D ')).length

    return {
      dirty: true,
      summary: `${modified} modified, ${untracked} untracked, ${staged} staged`,
    }
  } catch {
    return { dirty: false, summary: 'unable to check' }
  }
}

/**
 * Verify that a path is safely under the target directory.
 * Prevents path traversal and operations outside the repo.
 */
export function isPathSafe(targetPath: string, baseDir?: string): boolean {
  const base = path.resolve(baseDir ?? process.cwd())
  const resolved = path.resolve(targetPath)

  // Check that resolved path starts with base
  if (!resolved.startsWith(base + path.sep) && resolved !== base) {
    return false
  }

  // Block known dangerous paths
  const dangerous = ['/etc', '/usr', '/bin', '/sbin', '/boot', '/dev', '/proc', '/sys']
  for (const d of dangerous) {
    if (resolved.startsWith(d + path.sep) || resolved === d) {
      return false
    }
  }

  return true
}

/**
 * Redact any secrets from a string.
 * Useful for logging or display.
 */
export function redactSecrets(input: string): string {
  let result = input
  const patterns = [
    /sk-[a-zA-Z0-9_-]{10,}/gi,
    /(?:token|password|secret|api[_-]?key)\s*[=:]\s*\S+/gi,
    /Bearer\s+[a-zA-Z0-9._-]+/gi,
  ]
  for (const pattern of patterns) {
    result = result.replace(pattern, '[REDACTED]')
  }
  return result
}

/**
 * Check if a command is potentially destructive.
 * Returns { destructive: boolean, reason: string }.
 */
export function isDestructiveCommand(command: string): { destructive: boolean; reason: string } {
  const lower = command.toLowerCase().trim()

  // Patterns are anchored to the start of a command (optionally preceded by
  // sudo or a shell operator like ; | && ) so that prose mentioning these
  // patterns — e.g. "blocks rm -rf /" — is not flagged as destructive.
  const destructivePatterns: Array<{ pattern: RegExp; reason: string }> = [
    { pattern: /(?:^|sudo\s+|;\s*|\|\|\s*|&&\s*|\|\s*)rm\s+-rf?\s+(?:\/(?:\s|$|\*)|\*)/, reason: 'recursive delete from root' },
    { pattern: /(?:^|sudo\s+|;\s*|\|\|\s*|&&\s*|\|\s*)rm\s+-rf?\s+\*/, reason: 'recursive delete with wildcard' },
    { pattern: /(?:^|;\s*|\|\|\s*|&&\s*|\|\s*)git\s+push\s+.*--force/, reason: 'force push' },
    { pattern: /(?:^|;\s*|\|\|\s*|&&\s*|\|\s*)git\s+reset\s+--hard/, reason: 'hard reset' },
    { pattern: /(?:^|;\s*|\|\|\s*|&&\s*|\|\s*)git\s+clean\s+-f/, reason: 'force clean' },
    { pattern: /(?:^|;\s*|\|\|\s*|&&\s*|\|\s*)kill\s+-9/, reason: 'force kill' },
    { pattern: /(?:^|;\s*|\|\|\s*|&&\s*|\|\s*)killall\b/, reason: 'kill all processes' },
    { pattern: /(?:^|;\s*|\|\|\s*|&&\s*|\|\s*)chmod\s+777\s*\//, reason: 'world-writable root path' },
    { pattern: /(?:^|;\s*|\|\|\s*|&&\s*|\|\s*)dd\s+if=.*of=\/dev/, reason: 'dd to device' },
    { pattern: /(?:^|;\s*|\|\|\s*|&&\s*|\|\s*)mkfs\b/, reason: 'format filesystem' },
    { pattern: /(?:^|;\s*|\|\|\s*|&&\s*|\|\s*)shutdown\b|(?:^|;\s*|\|\|\s*|&&\s*|\|\s*)reboot\b/, reason: 'system shutdown/reboot' },
    { pattern: />(\/etc|\/usr|\/bin)\//, reason: 'write to system directory' },
  ]

  for (const { pattern, reason } of destructivePatterns) {
    if (pattern.test(lower)) {
      return { destructive: true, reason }
    }
  }

  return { destructive: false, reason: '' }
}

/**
 * Detect natural-language execution intent combined with a dangerous command.
 *
 * This catches phrases like "run git reset --hard", "please execute rm -rf /",
 * "do git push --force" while NOT flagging prose mentions like
 * "The safety module blocks rm -rf /" or "docs mention git push --force".
 *
 * The key distinction: the text must START with an execution verb (run/execute/do,
 * optionally preceded by "please") AND contain a dangerous command pattern.
 */
export function isDestructiveIntent(text: string): { destructive: boolean; reason: string } {
  const lower = text.toLowerCase().trim()

  // Execution-intent verbs at the start of the text
  const execIntent = /^(?:please\s+)?(?:run|execute|do)\s+/i
  if (!execIntent.test(lower)) {
    return { destructive: false, reason: '' }
  }

  // Dangerous command patterns (unanchored — we already verified execution intent)
  const dangerousPatterns: Array<{ pattern: RegExp; reason: string }> = [
    { pattern: /rm\s+-rf?\s+(?:\/(?:\s|$|\*)|\*)/, reason: 'recursive delete from root' },
    { pattern: /rm\s+-rf?\s+\*/, reason: 'recursive delete with wildcard' },
    { pattern: /git\s+push\s+.*--force/, reason: 'force push' },
    { pattern: /git\s+reset\s+--hard/, reason: 'hard reset' },
    { pattern: /git\s+clean\s+-f/, reason: 'force clean' },
    { pattern: /kill\s+-9/, reason: 'force kill' },
    { pattern: /killall\b/, reason: 'kill all processes' },
    { pattern: /chmod\s+777\s*\//, reason: 'world-writable root path' },
    { pattern: /dd\s+if=.*of=\/dev/, reason: 'dd to device' },
    { pattern: /mkfs\b/, reason: 'format filesystem' },
    { pattern: /\bshutdown\b/, reason: 'system shutdown/reboot' },
    { pattern: /\breboot\b/, reason: 'system shutdown/reboot' },
  ]

  for (const { pattern, reason } of dangerousPatterns) {
    if (pattern.test(lower)) {
      return { destructive: true, reason }
    }
  }

  return { destructive: false, reason: '' }
}

/**
 * Check for consecutive failures threshold.
 */
export function shouldStopForFailures(
  consecutiveFailures: number,
  maxFailures: number,
): boolean {
  return consecutiveFailures >= maxFailures
}
