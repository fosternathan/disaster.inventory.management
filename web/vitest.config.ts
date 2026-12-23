import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    // The default worker pool intermittently fails every file at startup ("Cannot read properties of undefined (reading 'config')")
    // on vitest 5.1; vmThreads is stable, keeps per-file isolation and creates jsdom once per worker.
    pool: 'vmThreads',
    clearMocks: true,
    // jsdom + Fluent dropdown/user-event interactions are slow when all files run in parallel.
    testTimeout: 20000,
    // Timing-sensitive Fluent dialog tests occasionally miss their window on a loaded CI runner (different tests each time,
    // passing locally); retry there so a one-off flake does not block the deploy. Local runs stay strict.
    retry: process.env.CI ? 2 : 0,
    setupFiles: ['./src/test/setup.ts'],
    // Fluent's focus manager (tabster) keeps a timer running; when a test file finishes just before it fires, jsdom is already gone and the
    // timer throws "Node is not defined" from inside tabster, failing an otherwise green run (seen on the coverage run in CI). Only that
    // exact error is ignored; anything else still fails the run.
    onUnhandledError(error) {
      const e = error as { name?: string; message?: string; stack?: string }
      if (e.name === 'ReferenceError' && e.message === 'Node is not defined' && e.stack?.includes('tabster')) return false
    },
    exclude: ['**/node_modules/**', 'e2e/**'], // Playwright specs run via `npm run test:e2e`
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.*', 'src/test/**', 'src/main.tsx', 'src/**/*.d.ts'],
      reporter: ['text-summary', 'cobertura', 'html'],
      // Floors sit just under today's numbers (2026-12-18: lines 55.1, statements 53.1, functions 43.8, branches 50.3) for a codebase that is
      // still mostly scaffolding. Raise them as each phase's screens land; never lower one to get a build green.
      thresholds: { lines: 54, statements: 52, functions: 43, branches: 49 },
    },
  },
})
