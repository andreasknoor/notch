/**
 * The admin app at /admin. It exists in the dev server only: it is not part of the build
 * and not a Vercel function. Requests are accepted from this machine only.
 */
import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import type { ChangeStore, Database } from '../types.js'
import { isAccountId, listAccounts, removeAccount } from './accounts.js'

export type AdminServices = { db: Database; store: ChangeStore }
export type AdminTarget = { name: 'local' | 'production'; services: () => Promise<AdminServices> }

const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1']

/**
 * Keeps other machines and other web pages out: the connection must come from this machine,
 * be addressed to localhost (no DNS rebinding), and calls to the API need a header that a
 * foreign page cannot send without being refused.
 */
export function mayAccess(req: Pick<IncomingMessage, 'headers' | 'socket'>, api: boolean): boolean {
  const host = req.headers.host ?? ''
  const { origin } = req.headers
  return (
    LOOPBACK.includes(req.socket.remoteAddress ?? '') &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) &&
    (origin === undefined || origin === `http://${host}`) &&
    (!api || req.headers['x-notch-admin'] === '1')
  )
}

export function adminMiddleware(root: string, target: AdminTarget) {
  let services: Promise<AdminServices> | undefined
  const connect = () => (services ??= target.services())

  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = req.url?.split('?')[0] ?? ''
    if (path !== '/admin' && !path.startsWith('/admin/')) return next()
    const api = path.startsWith('/admin/api/')
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      res.end(JSON.stringify(body))
    }
    if (!mayAccess(req, api)) return send(403, { error: 'forbidden' })

    try {
      if (!api) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' })
        return res.end(readFileSync(resolve(root, 'server/admin/page.html'), 'utf8').replaceAll('__TARGET__', target.name))
      }
      if (path === '/admin/api/accounts' && req.method === 'GET') {
        const { db, store } = await connect()
        return send(200, await listAccounts(db, store))
      }
      if (path === '/admin/api/action' && req.method === 'POST') {
        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(chunk as Buffer)
        const { id, action } = JSON.parse(Buffer.concat(chunks).toString()) as { id?: unknown; action?: unknown }
        if (!isAccountId(id)) return send(400, { error: 'id' })
        const { db, store } = await connect()
        if (action === 'block') await store.block(id)
        else if (action === 'unblock') await store.unblock(id)
        else if (action === 'delete') await removeAccount(db, store, id)
        else return send(400, { error: 'action' })
        return send(200, { ok: true })
      }
      return send(404, { error: 'unknown' })
    } catch (error) {
      services = undefined
      console.error('admin failed:', (error as Error).message)
      return send(500, { error: (error as Error).message })
    }
  }
}
