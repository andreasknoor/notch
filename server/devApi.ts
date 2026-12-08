/**
 * Serves /api/sync in the local dev and preview servers with an embedded Postgres and an
 * in-memory change store, so sync can be tried without any cloud account.
 */
import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { handleDelete, handleSync, type Services } from './handler.js'
import { memoryStore } from './memoryStore.js'

function middleware(root: string, dataDir?: string) {
  let services: Promise<Services> | undefined
  const start = async (): Promise<Services> => {
    const { pgliteDatabase } = await import('./pglite.js')
    const schema = readFileSync(resolve(root, 'server/schema.sql'), 'utf8')
    return { db: await pgliteDatabase(schema, dataDir && resolve(root, dataDir)), store: memoryStore() }
  }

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
      services ??= start()
      const handler = req.method === 'POST' ? handleSync : handleDelete
      const response = await handler(request, await services)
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
      server.middlewares.use(middleware(server.config.root, '.dev-db'))
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware(server.config.root))
    },
  }
}
