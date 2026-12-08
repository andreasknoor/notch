import { expect, test } from '@playwright/test'
import { addCounter, expectValue, open, tap } from './helpers'

test('counts, undoes, backdates and keeps it all after a reload', async ({ page }) => {
  await open(page)
  await addCounter(page, 'Interviews')
  await tap(page, 'Interviews')
  await tap(page, 'Interviews')
  await expectValue(page, 'Interviews', 2)

  await page.getByRole('button', { name: 'Details for Interviews' }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.detail-value')).toHaveText('1')
  await page.getByRole('button', { name: 'Subtract one' }).click()
  await expect(page.locator('.detail-value')).toHaveText('0')

  await page.getByRole('button', { name: 'Backdate' }).click()
  await page.getByLabel('Date and time').fill('2026-01-15T09:30')
  await page.getByLabel('Note (optional)').fill('added later')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('added later').first()).toBeVisible()

  await page.reload()
  await expect(page.getByText('added later').first()).toBeVisible()
})

test('logo leads back to the counters', async ({ page }) => {
  await open(page, '/#/settings')
  await page.getByRole('button', { name: 'Notch: go to start page' }).click()
  await expect(page.getByRole('heading', { name: 'Counters', exact: true })).toBeVisible()
})

test('starts and counts without a network', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit in Playwright cannot reload offline from a service worker')
  await open(page)
  await addCounter(page, 'Offline')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload()
  await tap(page, 'Offline')
  await expectValue(page, 'Offline', 1)
})
