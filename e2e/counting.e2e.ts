import { expect, test } from '@playwright/test'
import { addCounter, expectAccessible, expectValue, open, tap } from './helpers'

test('counts, undoes, backdates and keeps it all after a reload', async ({ page }) => {
  await open(page)
  await addCounter(page, 'Interviews')
  await tap(page, 'Interviews')
  await tap(page, 'Interviews')
  await expectValue(page, 'Interviews', 2)

  await page.getByRole('button', { name: 'Details for Interviews' }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.detail-value')).toHaveText('1')
  await page.getByRole('button', { name: 'Subtract one' }).click()
  await expect(page.locator('.detail-value')).toHaveText('0')

  await page.getByRole('button', { name: 'Backdate' }).click()
  await page.getByLabel('Date and time').fill('2026-01-15T09:30')
  await page.getByLabel('Note (optional)').fill('added later')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('added later').first()).toBeVisible()

  await page.reload()
  await expect(page.getByText('added later').first()).toBeVisible()
})

test('+1 in the detail view stores the typed note and clears the field', async ({ page }) => {
  await open(page)
  await addCounter(page, 'Calls')
  await page.getByRole('button', { name: 'Details for Calls' }).click()
  const field = page.getByLabel('Note for next count')
  await expect(field).toHaveValue('')
  await field.fill('very friendly')
  await page.locator('.big-plus').click()
  await expect(page.getByText('very friendly').first()).toBeVisible()
  await expect(field).toHaveValue('')
})

test('logo leads back to the counters', async ({ page }) => {
  await open(page, '/#/settings')
  await page.getByRole('button', { name: 'Notch: go to start page' }).click()
  await expect(page.getByRole('heading', { name: 'Counters', exact: true })).toBeVisible()
})

test('starts and counts without a network', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit in Playwright cannot reload offline from a service worker')
  await open(page)
  await addCounter(page, 'Offline')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload()
  await tap(page, 'Offline')
  await expectValue(page, 'Offline', 1)
})

test('shows an optional description below the name, which can be changed and removed', async ({ page }) => {
  await open(page, '/#/new')
  await page.getByLabel('Name', { exact: true }).fill('Interviews')
  await page.getByLabel('Description (optional)').fill('Only with paying customers')
  await page.getByRole('button', { name: 'Save' }).click()
  const tile = page.getByRole('button', { name: /^Interviews: \+/ })
  await expect(tile).toContainText('Only with paying customers')
  await expect(tile).toHaveAccessibleDescription('Only with paying customers')
  await expectAccessible(page)

  const edit = async (value: string) => {
    await page.getByRole('button', { name: 'Details for Interviews' }).click()
    await page.getByRole('button', { name: 'Edit' }).click()
    await page.getByLabel('Description (optional)').fill(value)
    await page.getByRole('button', { name: 'Save' }).click()
    // saving goes back on its own; navigating before that would race with it
    await expect(page.getByLabel('Description (optional)')).toHaveCount(0)
  }
  await edit('Prospects count too')
  await expect(page.getByText('Prospects count too').first()).toBeVisible()
  await open(page)
  await expect(tile).toContainText('Prospects count too')
  await edit('')
  await open(page)
  await expect(tile).not.toContainText('Prospects')
})

test('shows the total by default and says when a backdated count is outside the view', async ({ page }) => {
  await open(page)
  await addCounter(page, 'Calls')
  await page.getByRole('button', { name: 'Details for Calls' }).click()
  const value = page.locator('.detail-value')
  const view = (name: string) => page.locator('.detail').getByRole('button', { name, exact: true })
  await expect(view('Total')).toHaveAttribute('aria-pressed', 'true')

  const backdate = async () => {
    await page.getByRole('button', { name: 'Backdate' }).click()
    await page.getByLabel('Date and time').fill('2020-03-05T10:00')
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  }
  await backdate()
  await expect(value).toHaveText('1')
  await expect(page.getByText('saved for')).toHaveCount(0)

  await view('Today').click()
  await expect(value).toHaveText('0')
  await backdate()
  await expect(page.getByText('+1 saved for Mar 5, 2020. It is not part of “Today”.')).toBeVisible()
  await expectAccessible(page)
  await view('Total').click()
  await expect(value).toHaveText('2')

  // the choice is not remembered: a new start shows the total again
  await view('Week').click()
  await open(page)
  // only a reload is a new start; going to another hash is not
  await page.reload()
  await expect(page.getByRole('button', { name: 'Total', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expectValue(page, 'Calls', 2)
})

test('resets a counter after asking, keeping the old values in the archive', async ({ page }) => {
  await open(page)
  await addCounter(page, 'Calls')
  await tap(page, 'Calls')
  await tap(page, 'Calls')
  await page.getByRole('button', { name: 'Details for Calls' }).click()

  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(page.getByRole('dialog')).toContainText('The current total (2)')
  await expectAccessible(page)
  await page.getByRole('dialog').locator('.button-row').getByRole('button', { name: 'Cancel' }).click()
  await expect(page.locator('.detail-value')).toHaveText('2')

  await page.getByRole('button', { name: 'Reset' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Reset' }).click()
  await expect(page.locator('.detail-value')).toHaveText('0')
  await expect(page.getByText('Reset. The old values are in the archive.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reset' })).toHaveCount(0)

  await page.evaluate(() => (location.hash = '#/settings/counters'))
  await expect(page.locator('.archived-name')).toHaveText(/^Calls \(until /)
})

