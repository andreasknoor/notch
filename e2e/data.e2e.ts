import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { addCounter, expectAccessible, expectValue, go, open, tap } from './helpers'

test('restores a downloaded backup on an empty device', async ({ page, browser }, info) => {
  // on touch devices the export opens the share sheet, which a test cannot operate
  await page.addInitScript(() => (navigator.canShare = () => false))
  await open(page)
  await addCounter(page, 'Demos')
  await tap(page, 'Demos')
  await go(page, 'Settings')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON backup' }).click()])
  const file = info.outputPath('backup.json')
  await download.saveAs(file)

  const context = await browser.newContext(info.project.use)
  const other = await context.newPage()
  await open(other, '/#/settings')
  const choose = async (path: string | { name: string; mimeType: string; buffer: Buffer }) => {
    const [chooser] = await Promise.all([other.waitForEvent('filechooser'), other.getByRole('button', { name: 'Import backup' }).click()])
    await chooser.setFiles(path)
  }

  await choose({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"other"}') })
  await expect(other.getByText('not a valid Notch backup')).toBeVisible()

  await choose(file)
  await expect(other.getByRole('dialog')).toContainText('Counters: 1, counts: 1')
  await expectAccessible(other)
  await other.getByRole('dialog').getByRole('button', { name: 'Import', exact: true }).click()
  await expect(other.getByText('Import finished')).toBeVisible()
  await go(other, 'Counters')
  await expectValue(other, 'Demos', 1)

  await go(other, 'Settings')
  await choose(file)
  await other.getByRole('dialog').getByRole('button', { name: 'Import', exact: true }).click()
  await expect(other.getByText('Nothing to take over')).toBeVisible()
  await context.close()
})

test('shows insights and a report', async ({ page }) => {
  await open(page)
  await addCounter(page, 'Calls')
  await tap(page, 'Calls')
  await go(page, 'Insights')
  await expect(page.getByRole('table').first()).toContainText('Calls')
  await expectAccessible(page)
  await page.evaluate(() => (location.hash = '#/report'))
  await expect(page.getByRole('button', { name: 'Print / save as PDF' })).toBeVisible()
  await expectAccessible(page)
})

for (const scheme of ['light', 'dark'] as const) {
  test(`main screens are accessible (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await open(page)
    await addCounter(page, 'Calls')
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Details for Calls' }).click()
    await expectAccessible(page)
    for (const tab of ['sync', 'counters', 'app']) {
      await open(page, `/#/settings/${tab}`)
      await expectAccessible(page)
    }
  })
}

test('remembers the click sound per device', async ({ page }) => {
  await open(page, '/#/settings/app')
  const group = page.getByRole('group', { name: 'Click sound' })
  await group.getByRole('button', { name: 'On' }).click()
  await page.reload()
  await expect(group.getByRole('button', { name: 'On' })).toHaveAttribute('aria-pressed', 'true')
})

test('shows the version in the settings', async ({ page }) => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
  await open(page, '/#/settings/app')
  await expect(page.getByText(`Version ${version.split('.').slice(0, 2).join('.')}`, { exact: true })).toBeVisible()
})

test('offers a second set of colours and keeps the chosen one visible', async ({ page }) => {
  await open(page, '/#/new')
  const swatches = page.locator('.swatches input')
  await expect(swatches).toHaveCount(10)
  await page.getByRole('button', { name: 'More colours' }).click()
  await expect(swatches).toHaveCount(20)
  await expectAccessible(page)
  await page.getByRole('radio', { name: 'Plum' }).check()
  await page.getByLabel('Name', { exact: true }).fill('Plum counter')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByRole('button', { name: 'Details for Plum counter' }).click()
  await page.getByRole('button', { name: 'Edit' }).click()
  await expect(page.getByRole('radio', { name: 'Plum' })).toBeChecked()
})

test('asks for persistent storage once there is a counter and shows the answer', async ({ page }) => {
  await page.addInitScript(() => {
    let granted = false
    Object.defineProperty(navigator, 'storage', {
      value: { persisted: async () => granted, persist: async () => (granted = true) },
    })
  })
  await open(page, '/#/settings')
  await expect(page.getByText('The browser may remove the data')).toBeVisible()
  await addCounter(page, 'Keep me')
  await go(page, 'Settings')
  await expect(page.getByText('Storage: persistent')).toBeVisible()
})

test('shows the version next to the wordmark, on its baseline', async ({ page }) => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
  await open(page)
  await expect(page.locator('.appbar .wordmark .version')).toHaveText(`v${version.split('.').slice(0, 2).join('.')}`)
  // an empty inline box sits on the baseline of the text it is put into
  const [name, number] = await page.locator('.wordmark').evaluate((wordmark) =>
    [wordmark, wordmark.querySelector('.version')!].map((element) => {
      const probe = document.createElement('i')
      probe.style.cssText = 'display:inline-block;width:0;height:0'
      const line = document.createElement('span')
      line.append(element === wordmark ? 'N' : 'v', probe)
      element.append(line)
      const bottom = probe.getBoundingClientRect().bottom
      line.remove()
      return bottom
    }),
  )
  expect(Math.abs(name! - number!)).toBeLessThan(1.5)
})

test('opens the insights on the total, followed by week, month and custom', async ({ page }) => {
  await open(page)
  await addCounter(page, 'Calls')
  await tap(page, 'Calls')
  await go(page, 'Insights')
  const modes = page.getByRole('group', { name: 'Period' }).getByRole('button')
  await expect(modes).toHaveText(['Total', 'Week', 'Month', 'Custom'])
  await expect(modes.first()).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('compared with')).toHaveCount(0)
  await modes.nth(1).click()
  await expect(page.getByText('compared with')).toBeVisible()
  await expectAccessible(page)
})
