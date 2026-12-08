import { expect, test, type Page } from '@playwright/test'
import { addCounter, expectAccessible, expectValue, go, open, tap } from './helpers'

const syncNow = async (page: Page) => {
  await go(page, 'Einstellungen')
  const button = page.getByRole('button', { name: 'Jetzt synchronisieren' })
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
  await go(page, 'Einstellungen')
  expect(requests).toEqual([])
  await page.getByRole('button', { name: 'Sync aktivieren' }).click()
  await expect(page.getByText('Zuletzt synchronisiert')).toBeVisible()

  // the reminder opens the key even though this screen is already showing
  await page.getByRole('button', { name: 'Key ansehen' }).click()
  const key = await page.locator('.key-box .key').innerText()
  expect(key).toMatch(/^N(-[0-9A-HJKMNP-TV-Z]{4}){4}$/)
  await expectAccessible(page)
  await page.getByRole('button', { name: 'Gespeichert' }).click()

  await open(other, `/connect#k=${key}`)
  await other.getByRole('dialog').getByRole('button', { name: 'Verbinden' }).click()
  await expect(other.getByText('Zuletzt synchronisiert')).toBeVisible()
  expect(other.url()).not.toContain(key)
  await go(other, 'Zähler')
  await expectValue(other, 'Interviews', 1)

  // counting alone sends nothing right away
  requests.length = 0
  await go(page, 'Zähler')
  await tap(page, 'Interviews')
  await page.waitForTimeout(1000)
  expect(requests).toEqual([])

  await syncNow(page)
  await syncNow(other)
  await go(other, 'Zähler')
  await expectValue(other, 'Interviews', 2)

  await go(page, 'Einstellungen')
  await page.getByRole('button', { name: 'Key erneuern' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Key erneuern' }).click()
  await expect(page.getByText('Neuer Key erstellt')).toBeVisible()
  await syncNow(other).catch(() => undefined)
  await expect(other.getByText('Dieser Key ist nicht mehr gültig')).toBeVisible()

  await page.getByRole('button', { name: 'Sync beenden' }).click()
  await page.getByLabel('Auch die Daten auf dem Server löschen').check()
  await page.getByRole('dialog').getByRole('button', { name: 'Sync beenden' }).click()
  await expect(page.getByRole('button', { name: 'Sync aktivieren' })).toBeVisible()
  await context.close()
})
