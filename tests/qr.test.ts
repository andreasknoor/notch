import jsQR from 'jsqr'
import qrcode from 'qrcode-generator'
import { describe, expect, it } from 'vitest'
import { connectLink, generateKey, parseKey } from '../src/domain/syncKey'

describe('connect QR code', () => {
  it('can be read back by the scanner library', () => {
    const key = generateKey()
    const qr = qrcode(0, 'M')
    qr.addData(connectLink('https://notch.example.vercel.app', key))
    qr.make()
    const scale = 4
    const size = (qr.getModuleCount() + 8) * scale
    const pixels = new Uint8ClampedArray(size * size * 4).fill(255)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const row = Math.floor(y / scale) - 4
        const col = Math.floor(x / scale) - 4
        const inside = row >= 0 && col >= 0 && row < qr.getModuleCount() && col < qr.getModuleCount()
        if (inside && qr.isDark(row, col)) pixels.set([0, 0, 0], (y * size + x) * 4)
      }
    }
    expect(parseKey(jsQR(pixels, size, size)!.data)).toBe(key)
  })
})
