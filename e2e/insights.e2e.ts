import { expect, test, type Page } from '@playwright/test'
import { addCounter, go, open } from './helpers'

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
