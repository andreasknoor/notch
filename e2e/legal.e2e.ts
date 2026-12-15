import { expect, test } from '@playwright/test'
import { expectAccessible, go, open } from './helpers'

test('reaches the legal notice and the privacy policy from the settings', async ({ page }) => {
  await open(page)
  await go(page, 'Settings')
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

test('links to both pages at the end of every page', async ({ page }) => {
  await open(page)
  const links = page.getByRole('navigation', { name: 'Legal' })
  for (const where of ['/#/', '/#/new', '/#/stats', '/#/settings', '/#/settings/app', '/#/imprint']) {
    await page.evaluate((hash) => (location.hash = hash), where.slice(1))
    await links.scrollIntoViewIfNeeded()
    await expect(links.getByRole('button')).toHaveText(['Legal notice', 'Privacy'])
    await expect(links.getByRole('button').first()).toBeInViewport()
  }
  // the detail view is reached through the list
  await page.evaluate(() => (location.hash = '#/new'))
  await page.getByLabel('Name', { exact: true }).fill('Calls')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByRole('button', { name: 'Details for Calls' }).click()
  await links.scrollIntoViewIfNeeded()
  await expect(links.getByRole('button').first()).toBeInViewport()
  // a short page ends with them at the bottom of the window
  await page.evaluate(() => (location.hash = '#/settings/app'))
  const box = (await links.boundingBox())!
  const view = page.viewportSize()!
  expect(box.y + box.height).toBeGreaterThan(view.height * 0.6)
  await page.getByRole('button', { name: 'Privacy' }).click()
  await expect(page.getByRole('heading', { name: 'Your rights' })).toBeVisible()
})

test('the legal pages start at the left like every other page', async ({ page }) => {
  await open(page, '/#/privacy')
  const heading = (await page.getByRole('heading', { level: 1 }).boundingBox())!
  const card = (await page.locator('main section').first().boundingBox())!
  // after the back button, not pushed towards the middle
  expect(heading.x - card.x).toBeLessThan(90)
})

test('pages keep their width inside the frame that carries the footer', async ({ page }, info) => {
  await open(page, '/#/settings/app')
  const main = (await page.locator('main').boundingBox())!
  const width = page.viewportSize()!.width
  // a phone fills the window up to its margin; a wide window centres a column of at most 760 px
  if (width < 700) expect(main.width).toBeGreaterThan(width - 2)
  else {
    expect(main.width).toBeGreaterThan(700)
    expect(Math.abs(main.x * 2 + main.width - width)).toBeLessThan(2)
  }
  info.annotations.push({ type: 'width', description: String(main.width) })
})
