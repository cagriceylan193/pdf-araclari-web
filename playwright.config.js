import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'test/e2e',
  timeout: 90000,
  fullyParallel: true,
  workers: 4,
  reporter: [['list']],
  outputDir: 'yerel/e2e',
  use: { actionTimeout: 10000, browserName: 'webkit', hasTouch: true, deviceScaleFactor: 2, viewport: { width: 1180, height: 820 }, locale: 'tr-TR' },
});
