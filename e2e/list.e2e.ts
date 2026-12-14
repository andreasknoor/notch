import { expect, test } from '@playwright/test'
import { addCounter, expectAccessible, expectValue, go, open, tap } from './helpers'

test('undoes the last tap right in the list', async ({ page }) => {
  await open(page)
  await addCounter(page, 'Interviews')
  await tap(page, 'Interviews')
  await tap(page, 'Interviews')
  const bar = page.locator('.snack')
  await expect(bar).toContainText('+2')
  await expectAccessible(page)

  const undo = bar.getByRole('button', { name: 'Undo +1 for Interviews' })
  await undo.click()
  await expectValue(page, 'Interviews', 1)
  await expect(bar).toContainText('+1')
  await undo.click()
  await expectValue(page, 'Interviews', 0)
  await expect(bar).toBeHidden()

  await page.reload()
  await expectValue(page, 'Interviews', 0)
})

test('the undo bar leaves by itself', async ({ page }) => {
  await page.clock.install()
  await open(page)
  await addCounter(page, 'Calls')
  await tap(page, 'Calls')
  await expect(page.locator('.snack')).toBeVisible()
  await page.clock.fastForward(6500)
  await expect(page.locator('.snack')).toBeHidden()
  await expectValue(page, 'Calls', 1)
})

test('keeps the context of the numbers: step, goal period and period switch', async ({ page }) => {
  await open(page, '/#/new')
  await page.getByLabel('Name', { exact: true }).fill('Pages')
  await page.getByLabel('Step size').fill('10')
  await page.getByRole('combobox', { name: 'Goal' }).selectOption('week')
  await page.getByLabel('Target').fill('200')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.counter-step')).toHaveText('+10')

  await go(page, 'Settings')
  await page.getByRole('tab', { name: 'App' }).click()
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Compact' }).click()
  await go(page, 'Counters')
  await expect(page.locator('.counter-step')).toHaveText('+10')
  await expect(page.locator('.counter-goal')).toHaveText(/^0\/200 week$/)

  for (let i = 0; i < 16; i++) await addCounter(page, `Counter ${i}`)
  await page.evaluate(() => (location.hash = '#/'))
  // low enough that the list scrolls on the desktop grid too
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 420 })
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect(page.locator('.period-bar')).toHaveClass(/stuck/)
  await expect(page.getByRole('group', { name: 'Period shown' })).toBeInViewport()
})
