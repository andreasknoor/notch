import { expect, test } from '@playwright/test'
import { addCounter, expectValue, open, tap } from './helpers'

test('counts, undoes, backdates and keeps it all after a reload', async ({ page }) => {
  await open(page)
  await addCounter(page, 'Interviews')
  await tap(page, 'Interviews')
  await tap(page, 'Interviews')
  await expectValue(page, 'Interviews', 2)

  await page.getByRole('button', { name: 'Details zu Interviews' }).click()
  await page.getByRole('button', { name: 'Rückgängig' }).click()
  await expect(page.locator('.detail-value')).toHaveText('1')
  await page.getByRole('button', { name: 'Eins abziehen' }).click()
  await expect(page.locator('.detail-value')).toHaveText('0')

  await page.getByRole('button', { name: 'Nachtragen' }).click()
  await page.getByLabel('Datum und Uhrzeit').fill('2026-01-15T09:30')
  await page.getByLabel('Notiz (optional)').fill('nachgetragen')
  await page.getByRole('dialog').getByRole('button', { name: 'Speichern' }).click()
  await expect(page.getByText('nachgetragen').first()).toBeVisible()

  await page.reload()
  await expect(page.getByText('nachgetragen').first()).toBeVisible()
})

test('logo leads back to the counters', async ({ page }) => {
  await open(page, '/#/settings')
  await page.getByRole('button', { name: 'Notch: zur Startseite' }).click()
  await expect(page.getByRole('heading', { name: 'Zähler', exact: true })).toBeVisible()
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
