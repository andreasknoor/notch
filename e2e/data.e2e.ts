import { expect, test } from '@playwright/test'
import { addCounter, expectAccessible, expectValue, go, open, tap } from './helpers'

test('restores a downloaded backup on an empty device', async ({ page, browser }, info) => {
  // on touch devices the export opens the share sheet, which a test cannot operate
  await page.addInitScript(() => (navigator.canShare = () => false))
  await open(page)
  await addCounter(page, 'Demos')
  await tap(page, 'Demos')
  await go(page, 'Einstellungen')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON-Backup' }).click()])
  const file = info.outputPath('backup.json')
  await download.saveAs(file)

  const context = await browser.newContext(info.project.use)
  const other = await context.newPage()
  await open(other, '/#/settings')
  const choose = async (path: string | { name: string; mimeType: string; buffer: Buffer }) => {
    const [chooser] = await Promise.all([other.waitForEvent('filechooser'), other.getByRole('button', { name: 'Backup importieren' }).click()])
    await chooser.setFiles(path)
  }

  await choose({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"other"}') })
  await expect(other.getByText('kein gültiges Notch-Backup')).toBeVisible()

  await choose(file)
  await expect(other.getByRole('dialog')).toContainText('Zähler: 1, Zählungen: 1')
  await expectAccessible(other)
  await other.getByRole('dialog').getByRole('button', { name: 'Importieren' }).click()
  await expect(other.getByText('Import abgeschlossen')).toBeVisible()
  await go(other, 'Zähler')
  await expectValue(other, 'Demos', 1)

  await go(other, 'Einstellungen')
  await choose(file)
  await other.getByRole('dialog').getByRole('button', { name: 'Importieren' }).click()
  await expect(other.getByText('Nichts zu übernehmen')).toBeVisible()
  await context.close()
})

test('shows insights and a report', async ({ page }) => {
  await open(page)
  await addCounter(page, 'Calls')
  await tap(page, 'Calls')
  await go(page, 'Auswertung')
  await expect(page.getByRole('table').first()).toContainText('Calls')
  await expectAccessible(page)
  await page.evaluate(() => (location.hash = '#/report'))
  await expect(page.getByRole('button', { name: 'Drucken / als PDF speichern' })).toBeVisible()
  await expectAccessible(page)
})

for (const scheme of ['light', 'dark'] as const) {
  test(`main screens are accessible (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await open(page)
    await addCounter(page, 'Calls')
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Details zu Calls' }).click()
    await expectAccessible(page)
    await open(page, '/#/settings')
    await expectAccessible(page)
  })
}

test('remembers the click sound per device', async ({ page }) => {
  await open(page, '/#/settings')
  const group = page.getByRole('group', { name: 'Klick-Ton' })
  await group.getByRole('button', { name: 'An' }).click()
  await page.reload()
  await expect(group.getByRole('button', { name: 'An' })).toHaveAttribute('aria-pressed', 'true')
})
