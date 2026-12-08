// Writes public/third-party-licenses.txt for everything that is shipped to the browser.
// Run after changing dependencies: npm run licenses
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

// runtime dependencies, what they pull in, and the Workbox parts inside the service worker
export const SHIPPED = [
  '@fontsource-variable/inter', 'dexie', 'dexie-react-hooks', 'jsqr', 'qrcode-generator', 'react', 'react-dom', 'scheduler',
  'workbox-core', 'workbox-precaching', 'workbox-routing', 'workbox-window',
]

const root = new URL('../', import.meta.url)
const mit = readFileSync(new URL('LICENSE', root), 'utf8').split('\n').slice(4).join('\n')

const sections = SHIPPED.map((name) => {
  const dir = new URL(`node_modules/${name}/`, root)
  const { version, license } = JSON.parse(readFileSync(new URL('package.json', dir), 'utf8'))
  const files = readdirSync(dir).filter((f) => /^(licen[sc]e|notice|copying)/i.test(f)).sort()
  let text = files.map((f) => readFileSync(new URL(f, dir), 'utf8').trim()).join('\n\n')
  // ships without a licence file; the copyright line is in its source
  if (!text && name === 'qrcode-generator' && existsSync(new URL('dist/qrcode.js', dir))) {
    text = `Copyright (c) 2009 Kazuhiko Arase\n\n${mit.trim()}`
  }
  if (!text) throw new Error(`no licence text for ${name}`)
  return `${'-'.repeat(78)}\n${name} ${version} (${license})\n${'-'.repeat(78)}\n\n${text}`
})

writeFileSync(
  new URL('public/third-party-licenses.txt', root),
  `Notch includes the following open source software and fonts.\n\n${sections.join('\n\n')}\n`,
)
console.log(`${sections.length} licences written`)
