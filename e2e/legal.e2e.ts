import { expect, test } from '@playwright/test'
import { expectAccessible, go, open } from './helpers'

test('reaches the legal notice and the privacy policy from the settings', async ({ page }) => {
  await open(page)
  await go(page, 'Settings')
  await page.getByRole('tab', { name: 'App' }).click()
  await page.getByRole('button', { name: 'Legal notice' }).click()
  await expect(page.getByText('Example Street 1')).toBeVisible()
  await expect(page.getByRole('link', { name: 'jane@example.com' })).toBeVisible()
  await expectAccessible(page)

  const licenses = await page.request.get('/third-party-licenses.txt')
  expect(await licenses.text()).toContain('Copyright (c) 2009 Kazuhiko Arase')

  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Privacy', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your rights' })).toBeVisible()
  await expectAccessible(page)
})

test('links to the privacy policy where sync is turned on', async ({ page }) => {
  await open(page, '/#/settings')
  await page.getByRole('button', { name: 'What data sync stores' }).click()
  await expect(page.getByRole('heading', { name: 'Sync (optional)' })).toBeVisible()
})

test('runs under the production security headers without violating them', async ({ page }) => {
  const violations: string[] = []
  page.on('console', (message) => {
    if (/Content Security Policy|Content-Security-Policy/i.test(message.text())) violations.push(message.text())
  })
  await page.addInitScript(() =>
    document.addEventListener('securitypolicyviolation', (e) => console.error(`Content-Security-Policy: ${e.violatedDirective} ${e.blockedURI}`)),
  )
  const response = await page.goto('/')
  expect(response!.headers()['content-security-policy']).toContain("frame-ancestors 'none'")
  expect(response!.headers()['x-content-type-options']).toBe('nosniff')
  await page.locator('.brand').waitFor()
  await page.evaluate(() => (location.hash = '#/new'))
  await page.getByLabel('Name', { exact: true }).fill('Calls')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByRole('button', { name: /^Calls: \+/ }).click()
  await page.evaluate(() => (location.hash = '#/stats'))
  await page.getByRole('heading', { name: 'Table' }).waitFor()
  await page.getByRole('combobox', { name: 'Counter' }).selectOption({ label: 'Calls' })
  await page.getByRole('heading', { name: 'Trend' }).waitFor()
  await page.evaluate(() => (location.hash = '#/settings'))
  await page.getByRole('heading', { name: 'Settings' }).waitFor()
  expect(violations).toEqual([])
})
