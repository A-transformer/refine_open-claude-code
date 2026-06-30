// LSP / Code Intelligence detection and diagnostics
// This is a partial feature — detects available language servers
// and provides extension points for full LSP integration.

export interface LSPServerInfo {
  name: string
  available: boolean
  path: string | null
  version: string | null
}

export interface LSPDetectionResult {
  servers: LSPServerInfo[]
  anyAvailable: boolean
}

// Common language server commands to check
const LSP_COMMANDS: Array<{ name: string; cmd: string; args: string[] }> = [
  { name: 'TypeScript', cmd: 'typescript-language-server', args: ['--version'] },
  { name: 'Python (pyright)', cmd: 'pyright-langserver', args: ['--version'] },
  { name: 'Python (pylsp)', cmd: 'pylsp', args: ['--version'] },
  { name: 'Rust', cmd: 'rust-analyzer', args: ['--version'] },
  { name: 'Go', cmd: 'gopls', args: ['version'] },
  { name: 'C/C++', cmd: 'clangd', args: ['--version'] },
  { name: 'Java', cmd: 'jdtls', args: ['--version'] },
  { name: 'Ruby', cmd: 'solargraph', args: ['--version'] },
]

export async function detectLSPServers(): Promise<LSPDetectionResult> {
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const execFileAsync = promisify(execFile)

  const servers: LSPServerInfo[] = []

  for (const { name, cmd, args } of LSP_COMMANDS) {
    try {
      const { stdout } = await execFileAsync(cmd, args, { timeout: 5000 })
      const version = stdout.trim().split('\n')[0]
      servers.push({
        name,
        available: true,
        path: cmd,
        version,
      })
    } catch {
      servers.push({
        name,
        available: false,
        path: null,
        version: null,
      })
    }
  }

  return {
    servers,
    anyAvailable: servers.some(s => s.available),
  }
}

export function formatLSPDiagnostics(result: LSPDetectionResult): string {
  const lines = ['Code Intelligence (LSP) Detection', '']
  for (const server of result.servers) {
    const status = server.available ? '✓' : '✗'
    const version = server.version ? ` (${server.version})` : ''
    lines.push(`  ${status} ${server.name}${version}`)
  }
  if (!result.anyAvailable) {
    lines.push('')
    lines.push('No language servers detected.')
    lines.push('Install language servers for code intelligence features.')
  }
  return lines.join('\n')
}
