import { expect, test, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { addCounter, open, tap } from './helpers'

async function report(page: Page) {
  await open(page)
  await addCounter(page, 'Gespräche & Calls 🎉')
  await tap(page, 'Gespräche & Calls 🎉')
  await page.evaluate(() => (location.hash = '#/report'))
}

test('prints where the browser can', async ({ page }) => {
  await page.addInitScript(() => (window.print = () => document.body.setAttribute('data-printed', '1')))
  await report(page)
  await page.getByRole('button', { name: 'Print / save as PDF' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-printed', '1')
})

test('creates the PDF itself in an iOS home screen app and shares it', async ({ page }, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true })
    Object.defineProperty(navigator, 'canShare', { value: () => true })
    Object.defineProperty(navigator, 'share', {
      value: async ({ files }: { files: File[] }) => {
        const bytes = new Uint8Array(await files[0]!.arrayBuffer())
        Object.assign(window, { shared: { name: files[0]!.name, type: files[0]!.type, bytes: Array.from(bytes) } })
      },
    })
  })
  await report(page)
  // the share sheet is only used on touch devices; elsewhere the file is downloaded
  const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches)
  const button = page.getByRole('button', { name: 'Save or share as PDF' })
  let name: string
  let bytes: Buffer
  if (touch) {
    await button.click()
    const shared = await (await page.waitForFunction(() => (window as never as { shared?: object }).shared)).jsonValue()
    const file = shared as unknown as { name: string; type: string; bytes: number[] }
    expect(file.type).toBe('application/pdf')
    name = file.name
    bytes = Buffer.from(file.bytes)
  } else {
    const [download] = await Promise.all([page.waitForEvent('download'), button.click()])
    name = download.suggestedFilename()
    const chunks: Buffer[] = []
    for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer)
    bytes = Buffer.concat(chunks)
  }
  expect(name).toMatch(/^notch-month-\d{4}-\d\d-01\.pdf$/)
  expect(bytes.subarray(0, 8).toString()).toBe('%PDF-1.4')
  writeFileSync(info.outputPath('report.pdf'), bytes)
  if (process.env.KEEP_PDF) writeFileSync(`${process.env.KEEP_PDF}/${info.project.name}.pdf`, bytes)
})
