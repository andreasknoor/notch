import { expect, test, type Page } from '@playwright/test'
import { addCounter, expectAccessible, go, open } from './helpers'

/** Requests have to be seen and cut off, so the service worker stays out. */
test.use({ serviceWorkers: 'block' })

async function syncOn(page: Page) {
  await open(page)
  await addCounter(page, 'Interviews')
  await page.evaluate(() => (location.hash = '#/'))
  await go(page, 'Settings')
  await page.getByRole('button', { name: 'Turn on sync' }).click()
  await expect(page.getByText('Last synced')).toBeVisible()
  await page.getByText('Details and management').click()
}

const dialog = (page: Page) => page.getByRole('dialog')

test('asks again before server data is deleted', async ({ page }) => {
  await syncOn(page)
  const end = page.getByRole('button', { name: 'End sync' })
  await end.click()
  await dialog(page).getByRole('checkbox').check()
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()
  await end.click()
  await expect(dialog(page).getByRole('checkbox')).not.toBeChecked()
})

test('says that a failed renewal or deletion did not happen', async ({ page }) => {
  await syncOn(page)
  await page.route('**/api/sync', (route) => route.abort())

  await page.getByRole('button', { name: 'Renew key' }).click()
  await dialog(page).getByRole('button', { name: 'Renew key' }).click()
  await expect(dialog(page).getByRole('alert')).toContainText('The key was not renewed. The old key still works.')
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('button', { name: 'End sync' }).click()
  await dialog(page).getByRole('checkbox').check()
  await dialog(page).getByRole('button', { name: 'End sync' }).click()
  await expect(dialog(page).getByRole('alert')).toContainText('Sync is still on and nothing was deleted.')
  await expect(dialog(page).getByRole('alert')).not.toContainText('sent later')
})

test('a notice does not cover the end of a screen', async ({ page }) => {
  await open(page, '/#/new')
  // a failed write raises the only notice a test can bring up
  await page.evaluate(() => void setTimeout(() => Promise.reject(Object.assign(new Error(), { name: 'QuotaExceededError' }))))
  await expect(page.locator('.banner')).toBeVisible()
  // the room at the end appears with the next frame after the notice
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    const save = (await page.getByRole('button', { name: 'Save' }).boundingBox())!
    const banner = (await page.locator('.banner').boundingBox())!
    expect(save.y + save.height).toBeLessThanOrEqual(banner.y)
  }).toPass({ timeout: 3000 })
})

test('opens on sync and data and keeps the key to connect with folded away', async ({ page }) => {
  await open(page, '/#/settings')
  await expect(page.getByRole('tab', { name: 'Sync & data' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('main h2')).toHaveText(['Sync', 'Export & backup'])
  await expect(page.getByRole('textbox', { name: /Type or paste the key/ })).toBeHidden()
  await page.getByRole('button', { name: 'Connect with an existing key' }).click()
  await expect(page.getByRole('textbox', { name: /key/i })).toBeVisible()
  await expectAccessible(page)
})

test('keeps the chosen tab when coming back and moves through the tabs with the keys', async ({ page }) => {
  await open(page, '/#/settings')
  await page.getByRole('tab', { name: 'App' }).click()
  await page.getByRole('button', { name: 'Privacy', exact: true }).click()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('tab', { name: 'App' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: 'App' }).press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Sync & data' })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('main h2')).toHaveText(['Categories', 'Archive'])
})

test('shows on the tab that the key is not stored yet', async ({ page }) => {
  await open(page, '/#/settings')
  await page.getByRole('button', { name: 'Turn on sync' }).click()
  await expect(page.getByRole('tab', { name: /^Sync & data ?, Key not stored yet$/ })).toBeVisible()
  await expectAccessible(page)
  await page.getByRole('button', { name: 'I have stored it' }).click()
  await expect(page.getByRole('tab', { name: 'Sync & data', exact: true })).toBeVisible()
})
