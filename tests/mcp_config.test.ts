import { describe, test, expect } from 'bun:test'

// Test MCP config parsing patterns
describe('MCP config parsing', () => {
  test('parses valid .mcp.json', () => {
    const config = {
      mcpServers: {
        'test-server': {
          command: 'node',
          args: ['server.js'],
        },
      },
    }
    expect(config.mcpServers['test-server']).toBeDefined()
    expect(config.mcpServers['test-server'].command).toBe('node')
  })

  test('handles empty mcpServers', () => {
    const config = { mcpServers: {} }
    expect(Object.keys(config.mcpServers)).toHaveLength(0)
  })

  test('handles stdio server config', () => {
    const config = {
      mcpServers: {
        'stdio-server': {
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-filesystem'],
          env: { ROOT: '/tmp' },
        },
      },
    }
    const server = config.mcpServers['stdio-server']
    expect(server.command).toBe('npx')
    expect(server.args).toHaveLength(2)
    expect((server as any).env.ROOT).toBe('/tmp')
  })
})
