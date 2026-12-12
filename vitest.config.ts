import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: [
      '**/node_modules/**',
      'gitmem/**',
      'windows-bridge-core/**',
      'agent-orchestrator/**',
      'shadowbrain/**',
      'ai-router/**',
      'skills/**',
      'rutherford-mcp-server/**',
      'Agent-Brain-Hub/**'
    ]
  }
});
