import { planToDxf } from './dxf.js'
import { DRAWING } from './theme.js'

const XMLNS = 'http://www.w3.org/2000/svg'

export function download(filename, blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const safeFilename = (name, ext) =>
  `${(name || 'layout').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 60) || 'layout'}.${ext}`

/** Standalone SVG text of the viewer, with a solid background. */
export function serializeSvg(svg, { background = DRAWING.paper, scale = 1 } = {}) {
  const clone = svg.cloneNode(true)
  clone.setAttribute('xmlns', XMLNS)
  const [x, y, w, h] = clone.getAttribute('viewBox').split(/\s+/).map(Number)
  const pxPerUnit = 40 * scale
  clone.setAttribute('width', String(Math.round(w * pxPerUnit)))
  clone.setAttribute('height', String(Math.round(h * pxPerUnit)))
  clone.removeAttribute('class')
  clone.removeAttribute('style')
  clone.querySelectorAll('[data-export-hide]').forEach((n) => n.remove())
  const bg = document.createElementNS(XMLNS, 'rect')
  bg.setAttribute('x', String(x))
  bg.setAttribute('y', String(y))
  bg.setAttribute('width', String(w))
  bg.setAttribute('height', String(h))
  bg.setAttribute('fill', background)
  clone.insertBefore(bg, clone.firstChild)
  return new XMLSerializer().serializeToString(clone)
}

export function exportSvg(svg, name) {
  const text = serializeSvg(svg)
  download(safeFilename(name, 'svg'), new Blob([text], { type: 'image/svg+xml' }))
}

export async function exportPng(svg, name) {
  const text = serializeSvg(svg, { scale: 2 })
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.decoding = 'async'
    await new Promise((resolve, reject) => {
      img.onload = resolve
      img.onerror = () => reject(new Error('Could not render the drawing.'))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = Math.min(img.width || 1600, 8000)
    canvas.height = Math.min(img.height || 1200, 8000)
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('Could not create the PNG.')
    download(safeFilename(name, 'png'), blob)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function exportDxf(result, candidate, name) {
  download(safeFilename(name, 'dxf'), new Blob([planToDxf(result, candidate, name)], { type: 'image/vnd.dxf' }))
}

export function exportJson(data, name) {
  download(safeFilename(name, 'json'), new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
}
