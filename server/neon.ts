import { neon } from '@neondatabase/serverless'
import type { Database } from './types.js'

export function neonDatabase(url: string): Database {
  // HTTP driver: no pool, no open connection, one request per transaction
  const sql = neon(url)
  return {
    async transaction(statements) {
      const results = await sql.transaction(statements.map((s) => sql.query(s.text, s.params)))
      return results as Record<string, unknown>[][]
    },
  }
}
