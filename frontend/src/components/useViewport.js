import { useCallback, useEffect, useRef, useState } from 'react'
import { bounds } from '../lib/geometry.js'

const MIN_SPAN = 0.5
const MAX_SPAN = 40_000

/** viewBox (x, y, w, h) in SVG space, where svgY = -worldY. */
export function fitView(points, padRatio = 0.12, minSpan = 8) {
  const b = bounds(points)
  const w = Math.max(b.width, minSpan)
  const h = Math.max(b.height, minSpan)
  const pad = Math.max(w, h) * padRatio
  const cx = (b.minX + b.maxX) / 2
  const cy = (b.minY + b.maxY) / 2
  const spanW = w + pad * 2
  const spanH = h + pad * 2
  return { x: cx - spanW / 2, y: -cy - spanH / 2, w: spanW, h: spanH }
}

export function useViewport(initialPoints) {
  const svgRef = useRef(null)
  const [view, setView] = useState(() => fitView(initialPoints))

  const fit = useCallback((points) => setView(fitView(points)), [])

  const toWorld = useCallback((clientX, clientY) => {
    const svg = svgRef.current
    const ctm = svg?.getScreenCTM?.()
    if (!svg || !ctm) return null
    const pt = svg.createSVGPoint()
    pt.x = clientX
    pt.y = clientY
    const p = pt.matrixTransform(ctm.inverse())
    return { x: p.x, y: -p.y }
  }, [])

  const worldPerPixel = useCallback(() => {
    const ctm = svgRef.current?.getScreenCTM?.()
    return ctm && ctm.a ? 1 / ctm.a : view.w / 800
  }, [view.w])

  const zoom = useCallback((factor, center) => {
    setView((v) => {
      const w = Math.min(MAX_SPAN, Math.max(MIN_SPAN, v.w * factor))
      const k = w / v.w
      const h = v.h * k
      const cx = center ? center.x : v.x + v.w / 2
      const cy = center ? -center.y : v.y + v.h / 2
      return { x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k, w, h }
    })
  }, [])

  const panByPixels = useCallback(
    (dx, dy) => {
      const s = worldPerPixel()
      setView((v) => ({ ...v, x: v.x - dx * s, y: v.y - dy * s }))
    },
    [worldPerPixel],
  )

  // React attaches wheel listeners as passive, so zoom-on-wheel is added natively.
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return undefined
    const onWheel = (e) => {
      e.preventDefault()
      const center = toWorld(e.clientX, e.clientY)
      zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12, center)
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [toWorld, zoom])

  return { svgRef, view, setView, fit, toWorld, zoom, panByPixels, worldPerPixel }
}
