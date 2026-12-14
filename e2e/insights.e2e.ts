import { expect, test, type Page } from '@playwright/test'
import { addCounter, expectAccessible, go, open, tap } from './helpers'

const LONG = 'Donaudampfschifffahrtsgesellschaftskapitänsgespräche'

/** A count long ago gives the table enough columns to scroll. */
async function countLongAgo(page: Page, name: string) {
  await page.getByRole('button', { name: `Details for ${name}` }).click()
  await page.getByRole('button', { name: 'Backdate' }).click()
  await page.getByLabel('Date and time').fill('2025-01-15T09:30')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

/** how far the table is from its right end */
const rest = (page: Page) =>
  page.locator('.scroll:has(table)').evaluate((box) => Math.round(box.scrollWidth - box.clientWidth - box.scrollLeft))

test('shows the sum column of the table in full', async ({ page }) => {
  await open(page)
  await addCounter(page, 'Interviews')
  await countLongAgo(page, 'Interviews')
  await page.evaluate(() => (location.hash = '#/'))
  await go(page, 'Insights')
  await expect.poll(() => rest(page)).toBeLessThanOrEqual(1)

  // and again when the content grows without the periods changing, as with a late font
  await page.locator('table').evaluate((table) => (table.style.width = `${table.scrollWidth + 40}px`))
  await expect.poll(() => rest(page)).toBeLessThanOrEqual(1)
})

test('breaks a long name instead of printing it over the numbers', async ({ page }) => {
  await open(page)
  await addCounter(page, LONG)
  await go(page, 'Insights')
  const name = page.locator('tbody th').first()
  await expect(name).toBeVisible()
  expect(await name.evaluate((cell) => cell.scrollWidth - cell.clientWidth)).toBeLessThanOrEqual(1)
})

test('shows every counter by itself and compares without percentages', async ({ page }) => {
  await open(page)
  await addCounter(page, 'Interviews')
  await addCounter(page, 'Pages')
  await tap(page, 'Interviews')
  await go(page, 'Insights')
  await page.getByRole('button', { name: 'Week', exact: true }).click()

  // no sum of different things
  await expect(page.locator('.kpis')).toHaveCount(0)
  await expect(page.locator('.per-counter li')).toHaveCount(2)
  await expect(page.locator('.per-counter li').first()).toContainText('↑ +1 (was 0)')
  await expectAccessible(page)

  await page.getByRole('combobox', { name: 'Counter' }).selectOption({ label: 'Interviews' })
  await expect(page.locator('.kpis .card').first()).toContainText('This week so far')
  await expect(page.locator('.kpis')).not.toContainText('%')
  await expect(page.locator('.chart .partial')).toHaveCount(1)
  await expectAccessible(page)
})
