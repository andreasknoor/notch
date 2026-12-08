/** Real Postgres in WebAssembly, for the dev server and tests. */
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import type { Database } from './types.js'

export const readSchema = () => readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')

export async function pgliteDatabase(schema = readSchema(), dataDir?: string): Promise<Database> {
  const pg = new PGlite(dataDir)
  await pg.exec(schema)
  return {
    transaction: (statements) =>
      pg.transaction(async (tx) => {
        const results: Record<string, unknown>[][] = []
        for (const s of statements) results.push((await tx.query<Record<string, unknown>>(s.text, s.params)).rows)
        return results
      }),
  }
}
