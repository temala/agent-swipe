import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // git and process spawns are slow on corporate Windows machines (antivirus)
    testTimeout: 30000
  }
})
