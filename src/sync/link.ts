import { parseKey } from '../domain/syncKey'

/**
 * A connect link carries the key in the fragment, which never reaches the server.
 * It is taken out of the address bar and history right away.
 */
export function takeKeyFromLocation(): string | null {
  if (location.pathname !== '/connect') return null
  const key = parseKey(location.hash)
  history.replaceState(null, '', '/#/settings')
  return key
}
