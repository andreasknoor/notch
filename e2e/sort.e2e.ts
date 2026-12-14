import { expect, test, type Page } from '@playwright/test'
import { addCounter, expectAccessible, go, open } from './helpers'

const names = (page: Page) => page.locator('.counter-name')

test.describe('counters', () => {
test.beforeEach(async ({ page }) => {
  await open(page)
  for (const name of ['Alpha', 'Beta', 'Gamma']) await addCounter(page, name)
  await page.getByRole('button', { name: 'Sort' }).click()
})

test('sorts with the arrow buttons and keeps the order', async ({ page }) => {
  await expectAccessible(page)
  await page.getByRole('button', { name: 'Move Gamma up' }).click()
  await expect(names(page)).toHaveText(['Alpha', 'Gamma', 'Beta'])
  await page.getByRole('button', { name: 'Move Alpha down' }).click()
  await expect(names(page)).toHaveText(['Gamma', 'Alpha', 'Beta'])
  await page.getByRole('button', { name: 'Done' }).click()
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

  // and downwards again, once the rows have come to rest
  await page.waitForFunction(() => document.getAnimations().length === 0)
  const first = (await handles.nth(0).boundingBox())!
  const last = (await handles.nth(2).boundingBox())!
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2)
  await page.mouse.down()
  await page.mouse.move(last.x + last.width / 2, last.y + last.height - 4, { steps: 12 })
  await page.mouse.up()
  await expect(names(page)).toHaveText(['Alpha', 'Beta', 'Gamma'])
})

test('picks the row up: it follows the pointer and settles when let go', async ({ page }) => {
  const rows = page.locator('.sort-row')
  const gamma = rows.filter({ hasText: 'Gamma' })
  const handle = (await gamma.locator('.drag-handle').boundingBox())!
  const start = (await gamma.boundingBox())!
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await page.mouse.down()
  await expect(gamma).toHaveClass(/dragged/)
  // a little way only: not yet far enough to change places
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 - 20, { steps: 4 })
  await expect.poll(async () => Math.round(start.y - (await gamma.boundingBox())!.y)).toBeGreaterThanOrEqual(18)
  await expect(names(page)).toHaveText(['Alpha', 'Beta', 'Gamma'])
  // beyond the list it stays at the edge of its category
  await page.mouse.move(handle.x + handle.width / 2, 5, { steps: 8 })
  const first = (await rows.first().boundingBox())!
  const list = (await page.locator('.sort-list').boundingBox())!
  expect(first.y).toBeGreaterThan(list.y - 16)
  await page.mouse.up()
  await expect(gamma).not.toHaveClass(/dragged/)
  await expect(gamma).toHaveCSS('transform', 'none')
  await expect(names(page)).toHaveText(['Gamma', 'Alpha', 'Beta'])
})
})

test('sorts the categories in the settings', async ({ page }) => {
  await open(page)
  await go(page, 'Settings')
  await page.getByRole('tab', { name: 'Counters' }).click()
  for (const name of ['Sales', 'Support']) {
    await page.getByLabel('New category').fill(name)
    await page.getByLabel('New category').press('Enter')
    await expect(page.getByLabel(`Name of category ${name}`)).toBeVisible()
  }
  await page.getByRole('button', { name: 'Sort' }).click()
  await expectAccessible(page)
  await page.getByRole('button', { name: 'Move Support up' }).click()
  await expect(names(page)).toHaveText(['Support', 'Sales'])
  await page.getByRole('button', { name: 'Done' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Sort' }).click()
  await expect(names(page)).toHaveText(['Support', 'Sales'])
})
