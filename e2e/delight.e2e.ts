import { expect, test, type Page } from '@playwright/test'
import { expectAccessible, go, open, tap } from './helpers'

async function withGoal(page: Page, target: number) {
  await open(page, '/#/new')
  await page.getByLabel('Name', { exact: true }).fill('Calls')
  await page.getByRole('combobox', { name: 'Goal' }).selectOption('week')
  await page.getByLabel('Target').fill(String(target))
  await page.getByRole('button', { name: 'Save' }).click()
}

test('counts the taps of a series as notches, five to a group', async ({ page }) => {
  await withGoal(page, 20)
  const marks = page.locator('.tally path')
  await expect(marks).toHaveCount(0)
  for (let i = 0; i < 7; i++) await tap(page, 'Calls')
  await expect(page.locator('.tally svg')).toHaveCount(2)
  await expect(marks).toHaveCount(7)
  await page.locator('.snack').getByRole('button').click()
  await expect(marks).toHaveCount(6)
  // the bar stays as long as the pointer rests on it
  await page.mouse.move(0, 0)
  await expect(page.locator('.snack')).toBeHidden({ timeout: 10_000 })
  await expect(marks).toHaveCount(0)
})

test('marks a reached goal and takes the mark back with the count', async ({ page }) => {
  await withGoal(page, 2)
  await tap(page, 'Calls')
  await expect(page.locator('.reached')).toHaveCount(0)
  await tap(page, 'Calls')
  await expect(page.locator('.sweep')).toHaveCount(1)
  await expect(page.locator('.reached')).toContainText('Goal reached: 2/2 this week')
  await expect(page.locator('.sweep')).toHaveCount(0)
  await expectAccessible(page)
  await page.getByRole('button', { name: 'Details for Calls' }).click()
  await expect(page.locator('.detail .reached')).toContainText('2/2')
  await expectAccessible(page)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.reached')).toHaveCount(0)
})

test('leaves the compact list without notches', async ({ page }) => {
  await withGoal(page, 1)
  await go(page, 'Settings')
  await page.getByRole('tab', { name: 'App' }).click()
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Compact' }).click()
  await go(page, 'Counters')
  await tap(page, 'Calls')
  await expect(page.locator('.tally')).toHaveCount(0)
  await expect(page.locator('.counter-goal .reached')).toContainText('1/1')
})
