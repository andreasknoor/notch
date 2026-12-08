import { describe, expect, it } from 'vitest'
import { imagesToPdf } from '../src/domain/pdf'

const page = { jpeg: new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]), width: 10, height: 14 }
const text = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join('')

describe('pdf', () => {
  it('has one page per picture and a table that points at every object', () => {
    const file = text(imagesToPdf([page, page]))
    expect(file.startsWith('%PDF-1.4')).toBe(true)
    expect(file).toContain('/Count 2')
    const xref = Number(file.match(/startxref\n(\d+)/)![1])
    expect(file.slice(xref, xref + 4)).toBe('xref')
    const offsets = [...file.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]))
    expect(offsets).toHaveLength(8)
    offsets.forEach((offset, i) => expect(file.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true))
  })
})
