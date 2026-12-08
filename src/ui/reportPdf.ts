/**
 * The report as a PDF, for places where the browser cannot print: iOS ignores
 * window.print() in apps started from the home screen. The pages are drawn on a canvas,
 * so every character the device can show works. Everything here is synchronous, because
 * the share sheet must be opened directly from the tap.
 */
import { A4, imagesToPdf, type PageImage } from '../domain/pdf'

export type ReportTable = {
  title: string
  subtitle: string
  head: string[]
  groups: { name: string; rows: string[][] }[]
  total: string[]
}

/** pixels per point: about 180 dpi */
const SCALE = 2.5
const MARGIN = 48
const ROW = 22
/** right edges of the three number columns */
const COLUMNS = [A4.width - MARGIN - 140, A4.width - MARGIN - 66, A4.width - MARGIN]
const NAME_WIDTH = COLUMNS[0]! - MARGIN - 70

function newPage() {
  const canvas = document.createElement('canvas')
  canvas.width = A4.width * SCALE
  canvas.height = A4.height * SCALE
  const ctx = canvas.getContext('2d')!
  ctx.scale(SCALE, SCALE)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, A4.width, A4.height)
  return { canvas, ctx }
}

function toImage(canvas: HTMLCanvasElement): PageImage {
  const data = atob(canvas.toDataURL('image/jpeg', 0.92).split(',')[1]!)
  return { jpeg: Uint8Array.from(data, (c) => c.charCodeAt(0)), width: canvas.width, height: canvas.height }
}

export function reportPdf({ title, subtitle, head, groups, total }: ReportTable): Uint8Array<ArrayBuffer> {
  const pages = [newPage()]
  let { ctx } = pages[0]!
  let y = MARGIN

  const text = (value: string, x: number, size: number, weight = 400, color = '#15171a', align: CanvasTextAlign = 'left', width = A4.width - 2 * MARGIN) => {
    ctx.font = `${weight} ${size}px "Inter Variable", system-ui, sans-serif`
    ctx.fillStyle = color
    ctx.textAlign = align
    let shown = value
    while (shown.length > 1 && ctx.measureText(shown === value ? shown : `${shown}…`).width > width) shown = shown.slice(0, -1)
    ctx.fillText(shown === value ? shown : `${shown}…`, x, y)
  }
  const line = (color = '#d0d4da') => {
    ctx.fillStyle = color
    ctx.fillRect(MARGIN, y + 7, A4.width - 2 * MARGIN, 0.6)
  }
  const row = (cells: string[], weight: number) => {
    text(cells[0]!, MARGIN, 11, weight, '#15171a', 'left', NAME_WIDTH)
    cells.slice(1).forEach((cell, i) => text(cell, COLUMNS[i]!, 11, i === 0 ? 700 : weight, '#15171a', 'right', 72))
  }
  const heading = () => {
    head.forEach((cell, i) => text(cell, i === 0 ? MARGIN : COLUMNS[i - 1]!, 10, 600, '#4a505a', i === 0 ? 'left' : 'right', i === 0 ? NAME_WIDTH : 72))
    line('#15171a')
    y += ROW
  }
  /** starts a new page when `height` does not fit any more */
  const room = (height: number) => {
    if (y + height <= A4.height - MARGIN) return
    pages.push(newPage())
    ctx = pages.at(-1)!.ctx
    y = MARGIN + 12
    heading()
  }

  y += 20
  text(title, MARGIN, 22, 700)
  y += 20
  text(subtitle, MARGIN, 11, 400, '#4a505a')
  y += 36
  heading()
  for (const group of groups) {
    // never leave a category name alone at the foot of a page
    room(ROW * 2)
    y += 6
    text(group.name.toLocaleUpperCase(), MARGIN, 9, 600, '#4a505a')
    y += ROW - 2
    for (const cells of group.rows) {
      room(ROW)
      row(cells, 400)
      line()
      y += ROW
    }
  }
  room(ROW)
  y += 4
  row(total, 700)

  return imagesToPdf(pages.map((p) => toImage(p.canvas)))
}
