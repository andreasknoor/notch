import type { SyncRequest, SyncResponse } from '../domain/protocol'

export type SyncErrorCode = 'offline' | 'gone' | 'blocked' | 'limit' | 'rate' | 'daily' | 'clock' | 'server'

export class SyncFailure extends Error {
  constructor(
    readonly code: SyncErrorCode,
    /** with `clock`: the time of the server */
    readonly serverNow?: number,
  ) {
    super(code)
    this.name = 'SyncFailure'
  }
}

const codeFor = (status: number): SyncErrorCode =>
  status === 403 ? 'blocked' : status === 404 ? 'gone' : status === 413 ? 'limit' : status === 429 ? 'rate' : status === 422 ? 'clock' : 'server'

async function call(key: string, init: RequestInit): Promise<Response> {
  let response: Response
  try {
    response = await fetch('/api/sync', {
      ...init,
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      cache: 'no-store',
    })
  } catch {
    throw new SyncFailure('offline')
  }
  if (!response.ok) {
    const code = codeFor(response.status)
    // 429 is either "slow down" or the daily limit; the body says which. 422 tells the server time.
    const body = code === 'rate' || code === 'clock' ? ((await response.json().catch(() => ({}))) as { error?: string; now?: number }) : undefined
    throw new SyncFailure(body?.error === 'daily' ? 'daily' : code, typeof body?.now === 'number' ? body.now : undefined)
  }
  return response
}

/** One sync request; null means the server has nothing new. */
export async function postSync(key: string, body: SyncRequest, keepalive = false): Promise<SyncResponse | null> {
  const response = await call(key, { method: 'POST', body: JSON.stringify(body), keepalive })
  if (response.status === 204) return null
  try {
    return (await response.json()) as SyncResponse
  } catch {
    // e.g. a captive portal answering with a web page
    throw new SyncFailure('server')
  }
}

export async function deleteAccount(key: string): Promise<void> {
  await call(key, { method: 'DELETE' })
}
