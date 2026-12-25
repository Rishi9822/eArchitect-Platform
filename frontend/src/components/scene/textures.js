// Floor finishes, drawn on small canvases so that no image files are needed.
// One tile of a texture covers 2 x 2 m.

import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import { SCENE } from '../../lib/theme.js'

const SIZE = 256

function texture(draw) {
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  draw(ctx)
  const made = new CanvasTexture(canvas)
  made.colorSpace = SRGBColorSpace
  made.wrapS = RepeatWrapping
  made.wrapT = RepeatWrapping
  made.repeat.set(0.5, 0.5) // floor coordinates are in metres
  made.anisotropy = 4
  return made
}

const fill = (ctx, colour) => {
  ctx.fillStyle = colour
  ctx.fillRect(0, 0, SIZE, SIZE)
}

/** Planks in rows, their ends staggered. */
const planks = (ctx) => {
  fill(ctx, SCENE.wood)
  ctx.strokeStyle = SCENE.woodLine
  ctx.lineWidth = 2
  const rows = 10
  for (let i = 0; i < rows; i += 1) {
    const y = (i * SIZE) / rows
    const joint = ((i * 97) % SIZE) + 0.5
    ctx.beginPath()
    ctx.moveTo(0, y + 1)
    ctx.lineTo(SIZE, y + 1)
    ctx.moveTo(joint, y)
    ctx.lineTo(joint, y + SIZE / rows)
    ctx.stroke()
  }
}

const grid = (colour, line, count) => (ctx) => {
  fill(ctx, colour)
  ctx.strokeStyle = line
  ctx.lineWidth = 3
  for (let i = 0; i <= count; i += 1) {
    const at = (i * SIZE) / count
    ctx.beginPath()
    ctx.moveTo(at, 0)
    ctx.lineTo(at, SIZE)
    ctx.moveTo(0, at)
    ctx.lineTo(SIZE, at)
    ctx.stroke()
  }
}

const speckle = (colour, dot) => (ctx) => {
  fill(ctx, colour)
  ctx.fillStyle = dot
  for (let i = 0; i < 420; i += 1) ctx.fillRect((i * 149) % SIZE, (i * 211 + ((i * i) % 37)) % SIZE, 3, 3)
}

export function createTextures() {
  return {
    wood: texture(planks),
    tile: texture(grid(SCENE.tile, SCENE.tileLine, 5)),
    paver: texture(grid(SCENE.paver, SCENE.paverLine, 4)),
    stone: texture(grid(SCENE.stone, SCENE.stoneLine, 3)),
    lawn: texture(speckle(SCENE.lawn, SCENE.lawnDot)),
  }
}
