/** Sync key: 80 random bits as N-XXXX-XXXX-XXXX-XXXX in Crockford base32 (no I, L, O, U). */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const LENGTH = 16

const format = (chars: string) => `N-${chars.match(/.{4}/g)!.join('-')}`

export function generateKey(): string {
  // 256 is a multiple of 32, so taking the low five bits is unbiased.
  const bytes = crypto.getRandomValues(new Uint8Array(LENGTH))
  return format(Array.from(bytes, (b) => ALPHABET[b & 31]).join(''))
}

/** Canonical form of a typed, pasted or scanned key (also from a connect link), or null. */
export function parseKey(input: string): string | null {
  const fromLink = input.match(/#k=([^&\s]+)/)?.[1]
  let chars = (fromLink ?? input).toUpperCase().replace(/[\s-]/g, '')
  // Crockford: read the letters people confuse with digits as those digits.
  chars = chars.replace(/O/g, '0').replace(/[IL]/g, '1')
  if (chars.length === LENGTH + 1 && chars.startsWith('N')) chars = chars.slice(1)
  if (chars.length !== LENGTH || [...chars].some((c) => !ALPHABET.includes(c))) return null
  return format(chars)
}

export const connectLink = (origin: string, key: string) => `${origin}/connect#k=${key}`
