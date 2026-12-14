import { expect, test, type Page } from '@playwright/test'
import { addCounter, go, open } from './helpers'

/** Requests have to be seen and cut off, so the service worker stays out. */
test.use({ serviceWorkers: 'block' })

async function syncOn(page: Page) {
  await open(page)
  await addCounter(page, 'Interviews')
  await page.evaluate(() => (location.hash = '#/'))
  await go(page, 'Settings')
  await page.getByRole('button', { name: 'Turn on sync' }).click()
  await expect(page.getByText('Last synced')).toBeVisible()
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

test('the key reminder does not cover the end of a screen', async ({ page }) => {
  await syncOn(page)
  await page.evaluate(() => (location.hash = '#/new'))
  await expect(page.locator('.banner')).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  const save = (await page.getByRole('button', { name: 'Save' }).boundingBox())!
  const banner = (await page.locator('.banner').boundingBox())!
  expect(save.y + save.height).toBeLessThanOrEqual(banner.y)
})
