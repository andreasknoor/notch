import type { SyncRequest, SyncResponse } from '../domain/protocol'

export type SyncErrorCode = 'offline' | 'gone' | 'limit' | 'rate' | 'server'

export class SyncFailure extends Error {
  constructor(readonly code: SyncErrorCode) {
    super(code)
    this.name = 'SyncFailure'
  }
}

const codeFor = (status: number): SyncErrorCode =>
  status === 404 ? 'gone' : status === 413 ? 'limit' : status === 429 ? 'rate' : 'server'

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
  if (!response.ok) throw new SyncFailure(codeFor(response.status))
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
