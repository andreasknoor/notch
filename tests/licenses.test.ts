import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// server and build only dependencies are not shipped to the browser
const SERVER_ONLY = ['@neondatabase/serverless']

describe('third party licences', () => {
  it('lists every dependency that is shipped (run `npm run licenses` after changes)', () => {
    const { dependencies } = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string> }
    const notices = readFileSync('public/third-party-licenses.txt', 'utf8')
    for (const name of Object.keys(dependencies).filter((n) => !SERVER_ONLY.includes(n))) {
      expect(notices, name).toContain(`\n${name} `)
    }
  })
})
