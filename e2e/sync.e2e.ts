import { expect, test, type Page } from '@playwright/test'
import { addCounter, expectAccessible, expectValue, go, open, tap } from './helpers'

const syncNow = async (page: Page) => {
  await go(page, 'Settings')
  const button = page.getByRole('button', { name: 'Sync now' })
  await Promise.all([page.waitForResponse((r) => r.url().includes('/api/sync')), button.click()])
  await expect(button).toBeEnabled()
}

test('two devices: connect, count, renew the key, end sync', async ({ page, browser }, info) => {
  // requests have to be seen, so the service worker stays out
  const context = await browser.newContext({ ...info.project.use, serviceWorkers: 'block' })
  const other = await context.newPage()
  const requests: string[] = []
  page.on('request', (r) => r.url().includes('/api/') && requests.push(r.method()))

  await open(page)
  await addCounter(page, 'Interviews')
  await tap(page, 'Interviews')
  await go(page, 'Settings')
  expect(requests).toEqual([])
  await page.getByRole('button', { name: 'Turn on sync' }).click()
  await expect(page.getByText('Last synced')).toBeVisible()
  await page.getByText('Details and management').click()
  const latest = page.locator('.sync-log-entry').first()
  await expect(latest.locator('li')).toHaveText(['Counts: 1 new (Interviews 1)', 'Counters: 1 new'])
  await expect(latest.getByText('Received on this device: nothing')).toBeVisible()

  // the reminder sits in the sync card and stays until confirmed
  await expect(page.getByText('Store your sync key')).toBeVisible()
  await page.getByRole('button', { name: 'Connect another device' }).click()
  const key = await page.locator('.key-box .key').innerText()
  expect(key).toMatch(/^N(-[0-9A-HJKMNP-TV-Z]{4}){4}$/)
  await expect(page.getByText(/^Account ID: [0-9a-f]{8}$/)).toBeVisible()
  await expectAccessible(page)
  await page.getByRole('button', { name: 'I have stored it' }).click()
  await expect(page.getByText('Store your sync key')).toBeHidden()

  await open(other, `/connect#k=${key}`)
  await other.getByRole('dialog').getByRole('button', { name: 'Connect' }).click()
  await expect(other.getByText('Last synced')).toBeVisible()
  expect(other.url()).not.toContain(key)
  await go(other, 'Counters')
  await expectValue(other, 'Interviews', 1)

  // counting alone sends nothing right away
  requests.length = 0
  await go(page, 'Counters')
  await tap(page, 'Interviews')
  await page.waitForTimeout(1000)
  expect(requests).toEqual([])

  await syncNow(page)
  await syncNow(other)
  await expect(other.locator('.sync-log-entry').first().locator('li')).toHaveText(['Counts: 1 new (Interviews 1)'])
  await expect(other.getByText('Device connected')).toBeHidden()
  await other.getByText('Details and management').click()
  await other.getByText('Older syncs (1)').click()
  await expect(other.getByText(/Device connected/)).toBeVisible()
  await expectAccessible(other)
  await go(other, 'Counters')
  await expectValue(other, 'Interviews', 2)

  await go(page, 'Settings')
  await page.getByText('Details and management').click()
  await page.getByRole('button', { name: 'Renew key' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Renew key' }).click()
  await expect(page.getByText('New key created')).toBeInViewport()
  await expect(page.getByText('Store your sync key')).toBeVisible()
  await syncNow(other).catch(() => undefined)
  await expect(other.getByText('This key is no longer valid')).toBeVisible()

  if (!(await page.getByRole('button', { name: 'End sync' }).isVisible())) await page.getByText('Details and management').click()
  await page.getByRole('button', { name: 'End sync' }).click()
  await page.getByLabel('Also delete the data on the server').check()
  await page.getByRole('dialog').getByRole('button', { name: 'End sync' }).click()
  await expect(page.getByRole('button', { name: 'Turn on sync' })).toBeVisible()
  await context.close()
})
