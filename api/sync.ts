/** Vercel Function: POST syncs, DELETE removes the account. */
import { handleDelete, handleSync, type Services } from '../server/handler.js'
import { neonDatabase } from '../server/neon.js'
import { ipThrottle } from '../server/throttle.js'
import { upstashStore } from '../server/upstash.js'
import { LIMITS } from '../src/domain/protocol.js'

// lives as long as the function instance
const allowIp = ipThrottle(LIMITS.requestsPerMinutePerIp)

function services(): Services | null {
  const database = process.env.DATABASE_URL
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN
  if (!database || !url || !token) return null
  return { db: neonDatabase(database), store: upstashStore(url, token), allowIp }
}

async function run(request: Request, handler: typeof handleSync): Promise<Response> {
  try {
    const configured = services()
    return configured ? await handler(request, configured) : Response.json({ error: 'config' }, { status: 503 })
  } catch (error) {
    // never log the request: it carries the key
    console.error('sync failed:', (error as Error).message)
    return Response.json({ error: 'server' }, { status: 500 })
  }
}

export const POST = (request: Request) => run(request, handleSync)
export const DELETE = (request: Request) => run(request, handleDelete)
