// Creates the tables in the Neon project: npm run db:setup (reads DATABASE_URL from .env.local)
import { neon } from '@neondatabase/serverless'
import { readFileSync } from 'node:fs'

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is missing (put it into .env.local)')
  process.exit(1)
}
const sql = neon(process.env.DATABASE_URL)
const schema = readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '')
const statements = schema.split(';').map((s) => s.trim()).filter(Boolean)
await sql.transaction(statements.map((s) => sql.query(s)))
console.log(`done: ${statements.length} statements`)
