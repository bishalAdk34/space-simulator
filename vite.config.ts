import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: { port: 5178, strictPort: true, watch: { ignored: ['**/raw/**'] } },
  build: { target: 'es2022' },
  test: { include: ['tests/unit/**/*.test.ts'], pool: 'threads' },
});
