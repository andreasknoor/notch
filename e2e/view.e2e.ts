import { expect, test } from '@playwright/test'
import { addCounter, expectAccessible, go, open, tap } from './helpers'

test('switches to a compact list and remembers it on this device', async ({ page }) => {
  await open(page)
  await addCounter(page, 'Positive moments from the whole department')
  const row = page.locator('.counter').first()
  const height = async () => (await row.boundingBox())!.height
  const normal = await height()

  await go(page, 'Settings')
  await page.getByRole('tab', { name: 'App' }).click()
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Compact' }).click()
  await page.reload()
  await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Compact' })).toHaveAttribute('aria-pressed', 'true')
  await go(page, 'Counters')

  const compact = await height()
  expect(compact).toBeLessThan(normal)
  expect(compact).toBeGreaterThanOrEqual(44)
  await tap(page, 'Positive moments from the whole department')
  await expect(row.locator('.counter-value')).toHaveText('1')
  expect(await height()).toBe(compact)
  await expectAccessible(page)
})
