import { expect, test, type Page } from '@playwright/test'
import { addCounter, expectAccessible, open } from './helpers'

const names = (page: Page) => page.locator('.counter-name')

test.beforeEach(async ({ page }) => {
  await open(page)
  for (const name of ['Alpha', 'Beta', 'Gamma']) await addCounter(page, name)
  await page.getByRole('button', { name: 'Sortieren' }).click()
})

test('sorts with the arrow buttons and keeps the order', async ({ page }) => {
  await expectAccessible(page)
  await page.getByRole('button', { name: 'Gamma nach oben' }).click()
  await expect(names(page)).toHaveText(['Alpha', 'Gamma', 'Beta'])
  await page.getByRole('button', { name: 'Alpha nach unten' }).click()
  await expect(names(page)).toHaveText(['Gamma', 'Alpha', 'Beta'])
  await page.getByRole('button', { name: 'Fertig' }).click()
  await page.reload()
  await expect(names(page)).toHaveText(['Gamma', 'Alpha', 'Beta'])
})

test('sorts by dragging the handle', async ({ page }) => {
  const handles = page.locator('.drag-handle')
  const from = (await handles.nth(2).boundingBox())!
  const to = (await handles.nth(0).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + 4, { steps: 12 })
  await page.mouse.up()
  await expect(names(page)).toHaveText(['Gamma', 'Alpha', 'Beta'])

  // and downwards again
  const first = (await handles.nth(0).boundingBox())!
  const last = (await handles.nth(2).boundingBox())!
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2)
  await page.mouse.down()
  await page.mouse.move(last.x + last.width / 2, last.y + last.height - 4, { steps: 12 })
  await page.mouse.up()
  await expect(names(page)).toHaveText(['Alpha', 'Beta', 'Gamma'])
})
