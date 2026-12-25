// How much this device can draw. 'none' means no 3D: the 2D drawing is used.

const TIERS = Object.freeze({
  none: { tier: 'none' },
  low: { tier: 'low', pixelRatio: 1, antialias: false, shadows: false, shadowSize: 0 },
  medium: { tier: 'medium', pixelRatio: 1.5, antialias: true, shadows: true, shadowSize: 1024 },
  high: { tier: 'high', pixelRatio: 2, antialias: true, shadows: true, shadowSize: 2048 },
})

const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i

export function detectQuality(win = window) {
  // three.js needs WebGL 2. Asking first also keeps quiet where there are no canvases at all.
  if (!win.WebGL2RenderingContext) return TIERS.none
  let gl
  try {
    gl = win.document.createElement('canvas').getContext('webgl2')
  } catch {
    return TIERS.none
  }
  if (!gl) return TIERS.none
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const renderer = String((info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) || '')
  gl.getExtension('WEBGL_lose_context')?.loseContext() // browsers allow only a few at a time

  const { deviceMemory: memory = 8, hardwareConcurrency: cores = 4 } = win.navigator
  const touch = !!win.matchMedia?.('(pointer: coarse)').matches
  if (SOFTWARE.test(renderer) || memory <= 2 || cores <= 2) return TIERS.low
  if (touch || memory <= 4 || cores <= 4) return TIERS.medium
  return TIERS.high
}

let cached = null
export const deviceQuality = () => (cached ??= detectQuality())

/** Without a way to ask, nothing moves. */
export const prefersReducedMotion = (win = window) => (
  typeof win.matchMedia !== 'function' || win.matchMedia('(prefers-reduced-motion: reduce)').matches
)
