import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['pipeline/src/**/*.test.ts', 'apps/web/src/**/*.test.ts'],
    environment: 'node',
    // Veri klasörünü kopyalayan testler yavaş diskte ya da yük altında 5 saniyeyi aşıyor.
    testTimeout: 30_000,
  },
});
