/**
 * Serves /api/sync in the local dev and preview servers with an embedded Postgres and an
 * in-memory change store, so sync can be tried without any cloud account.
 *
 * The dev server also serves the admin app at /admin. It works on the same local data,
 * unless started with `npm run admin`, which points it at Neon and Upstash.
 */
import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import { loadEnv, type Plugin } from 'vite'
import { adminMiddleware, type AdminTarget } from './admin/devAdmin.js'
import { handleDelete, handleSync, type Services } from './handler.js'
import { memoryStore } from './memoryStore.js'

/** One local database and change store, started on first use. */
function localServices(root: string, dataDir?: string): () => Promise<Services> {
  let services: Promise<Services> | undefined
  return () =>
    (services ??= (async () => {
      const { pgliteDatabase } = await import('./pglite.js')
      const schema = readFileSync(resolve(root, 'server/schema.sql'), 'utf8')
      return { db: await pgliteDatabase(schema, dataDir && resolve(root, dataDir)), store: memoryStore() }
    })())
}

/** The real databases, with the credentials from .env.local. */
function productionTarget(mode: string, root: string): AdminTarget {
  return {
    name: 'production',
    async services() {
      const env = loadEnv(mode, root, ['DATABASE_URL', 'UPSTASH_', 'KV_'])
      const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL
      const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN
      if (!env.DATABASE_URL || !url || !token) throw new Error('Neon or Upstash credentials are missing in .env.local')
      const { neonDatabase } = await import('./neon.js')
      const { upstashStore } = await import('./upstash.js')
      return { db: neonDatabase(env.DATABASE_URL), store: upstashStore(url, token) }
    },
  }
}

function middleware(services: () => Promise<Services>) {

  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (req.url?.split('?')[0] !== '/api/sync' || (req.method !== 'POST' && req.method !== 'DELETE')) return next()
    try {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk as Buffer)
      const request = new Request('http://localhost/api/sync', {
        method: req.method,
        headers: req.headers as Record<string, string>,
        body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
      })
      const handler = req.method === 'POST' ? handleSync : handleDelete
      const response = await handler(request, await services())
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(Buffer.from(await response.arrayBuffer()))
    } catch (error) {
      console.error('dev sync failed:', error)
      res.writeHead(500).end()
    }
  }
}

export function syncDevApi(): Plugin {
  return {
    name: 'notch-sync-dev-api',
    configureServer(server) {
      const { root, mode } = server.config
      const local = localServices(root, '.dev-db')
      server.middlewares.use(middleware(local))
      const target: AdminTarget =
        process.env.NOTCH_ADMIN === 'production' ? productionTarget(mode, root) : { name: 'local', services: local }
      server.middlewares.use(adminMiddleware(root, target))
    },
    configurePreviewServer(server) {
      // the security headers of production, so the browser tests run under the same policy
      const { headers = [] } = JSON.parse(readFileSync(resolve(server.config.root, 'vercel.json'), 'utf8')) as {
        headers?: { headers: { key: string; value: string }[] }[]
      }
      server.middlewares.use((_req: IncomingMessage, res: ServerResponse, next: () => void) => {
        for (const { key, value } of headers.flatMap((h) => h.headers)) res.setHeader(key, value)
        next()
      })
      server.middlewares.use(middleware(localServices(server.config.root)))
    },
  }
}
