import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

// Ensure each test run uses an isolated task store file in a temp directory.
// This prevents tasks from leaking across test runs and from polluting the
// real .claude/local-tasks.json in the project root.
if (!process.env.CLAUDE_CODE_TASK_STORE_PATH) {
  const dir = mkdtempSync(path.join(tmpdir(), 'claude-code-test-'))
  process.env.CLAUDE_CODE_TASK_STORE_PATH = path.join(dir, 'local-tasks.json')
}
