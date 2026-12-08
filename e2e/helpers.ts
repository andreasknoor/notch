import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

export async function open(page: Page, path = '/') {
  await page.goto(path)
  await page.locator('.brand').waitFor()
}

export const go = (page: Page, label: 'Zähler' | 'Auswertung' | 'Einstellungen') =>
  page.locator('.nav').getByRole('button', { name: label, exact: true }).click()

export async function addCounter(page: Page, name: string) {
  await page.evaluate(() => (location.hash = '#/new'))
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByRole('button', { name: 'Speichern' }).click()
  await expect(page.getByText(name).first()).toBeVisible()
}

export const tap = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}: \\+`) }).click()

export const expectValue = (page: Page, name: string, value: number) =>
  expect(page.getByRole('button', { name: new RegExp(`^${name}: \\+\\d+, aktuell ${value}$`) })).toBeVisible()

/** WCAG A/AA by axe, plus the project's 44 px minimum for touch targets. */
export async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target)}`)).toEqual([])
  const small = await page.$$eval(
    'button, select, input:not([type=radio]):not([type=checkbox]):not([type=file])',
    (elements) =>
      elements
        .map((e) => ({ box: e.getBoundingClientRect(), name: e.getAttribute('aria-label') || e.textContent }))
        .filter(({ box }) => box.width && (box.width < 43.5 || box.height < 43.5))
        .map(({ box, name }) => `${name}: ${box.width}x${box.height}`),
  )
  expect(small).toEqual([])
}
