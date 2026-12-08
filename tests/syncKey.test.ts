import { describe, expect, it } from 'vitest'
import { connectLink, generateKey, parseKey } from '../src/domain/syncKey'

describe('sync key', () => {
  it('has the format N-XXXX-XXXX-XXXX-XXXX without confusable letters', () => {
    const keys = new Set(Array.from({ length: 200 }, () => generateKey()))
    expect(keys.size).toBe(200)
    for (const key of keys) expect(key).toMatch(/^N(-[0-9A-HJKMNP-TV-Z]{4}){4}$/)
  })

  it('accepts typed, pasted and linked keys', () => {
    const key = 'N-4F9K-QM2X-7HDR-PW3C'
    expect(parseKey(key)).toBe(key)
    expect(parseKey(' n 4f9k qm2x 7hdr pw3c ')).toBe(key)
    expect(parseKey('4F9KQM2X7HDRPW3C')).toBe(key)
    expect(parseKey(connectLink('https://notch.example', key))).toBe(key)
    expect(parseKey('N-OOOO-IIII-llll-0000')).toBe('N-0000-1111-1111-0000')
  })

  it('rejects everything else', () => {
    for (const input of ['', 'N-4F9K-QM2X-7HDR', 'N-4F9K-QM2X-7HDR-PW3U', 'https://example.com', 'N-4F9K-QM2X-7HDR-PW3C-AAAA']) {
      expect(parseKey(input), input).toBeNull()
    }
  })
})
