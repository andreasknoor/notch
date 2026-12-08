import { defineConfig, devices } from '@playwright/test'

/** Core flows against the production build; the preview server brings its own sync API. */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173', locale: 'en-GB', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'iphone-webkit', use: { ...devices['iPhone 14'], locale: 'en-GB' } },
  ],
  webServer: {
    // sample operator for the legal pages
    env: { VITE_OPERATOR_NAME: 'Jane Example', VITE_OPERATOR_ADDRESS: 'Example Street 1; 12345 Example City', VITE_OPERATOR_EMAIL: 'jane@example.com' },
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
