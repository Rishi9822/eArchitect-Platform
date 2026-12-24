import { describe, expect, it } from 'vitest'
import { parseLayoutResponse } from '../api/engine.js'
import { layoutResponse } from '../test/helpers.jsx'
import { dxfText, planToDxf } from './dxf.js'

/** Reads the group codes back; throws if the file is out of step. */
function read(text) {
  const lines = text.split('\r\n')
  expect(lines.pop()).toBe('')
  expect(lines.length % 2).toBe(0)
  const pairs = []
  for (let i = 0; i < lines.length; i += 2) {
    expect(lines[i]).toMatch(/^\d{1,3}$/)
    pairs.push([Number(lines[i]), lines[i + 1]])
  }
  return pairs
}

const result = () => parseLayoutResponse(layoutResponse())
const count = (pairs, code, value) => pairs.filter(([c, v]) => c === code && v === value).length

describe('planToDxf', () => {
  it('writes a complete R12 file with every layer an architect needs', () => {
    const r = result()
    const pairs = read(planToDxf(r, r.candidates[0], 'My plan'))
    expect(pairs.slice(0, 4)).toEqual([[0, 'SECTION'], [2, 'HEADER'], [9, '$ACADVER'], [1, 'AC1009']])
    expect(pairs.at(-1)).toEqual([0, 'EOF'])
    expect(count(pairs, 0, 'SECTION')).toBe(count(pairs, 0, 'ENDSEC'))
    expect(count(pairs, 0, 'TABLE')).toBe(count(pairs, 0, 'ENDTAB'))
    expect(count(pairs, 0, 'POLYLINE')).toBe(count(pairs, 0, 'SEQEND'))
    const start = pairs.findIndex(([c, v]) => c === 2 && v === 'ENTITIES')
    const used = new Set(pairs.slice(start).filter(([c]) => c === 8).map(([, v]) => v))
    for (const layer of ['A-WALL-EXTR', 'A-WALL-INTR', 'A-DOOR', 'A-GLAZ', 'A-FURN', 'A-FLOR-STRS', 'A-AREA-IDEN', 'A-ANNO-DIMS', 'C-PROP', 'C-PROP-STBK']) {
      expect(used, layer).toContain(layer)
    }
    const defined = new Set(pairs.slice(0, start).filter(([c]) => c === 2).map(([, v]) => v))
    for (const layer of used) expect(defined).toContain(layer)
  })

  it('is drawn in millimetres at true size', () => {
    const r = result()
    const pairs = read(planToDxf(r, r.candidates[0]))
    const start = pairs.findIndex(([c, v]) => c === 8 && v === 'C-PROP')
    const corners = []
    for (let i = start; pairs[i][1] !== 'SEQEND'; i += 1) {
      if (pairs[i][1] === 'VERTEX') corners.push([Number(pairs[i + 2][1]), Number(pairs[i + 3][1])])
    }
    expect(corners).toEqual(r.plot.boundary.map((p) => [Math.round(p.x * 1e6) / 1e3, Math.round(p.y * 1e6) / 1e3]))
  })

  it('a project name can add neither lines nor control codes', () => {
    const r = result()
    const pairs = read(planToDxf(r, r.candidates[0], 'A\r\n0\r\nINSERT\n%%d^J \\P घर'))
    expect(count(pairs, 0, 'INSERT')).toBe(0)
    expect(pairs.some(([c, v]) => c === 1 && v.startsWith('A  0  INSERT'))).toBe(true)
    expect(dxfText('घर')).toBe('\\U+0918\\U+0930')
    expect(dxfText('100%%c ^M')).toBe('100%c  M')
    expect(dxfText(null)).toBe('')
    expect(dxfText('x'.repeat(999))).toHaveLength(200)
  })

  it('refuses to write a broken number', () => {
    const r = result()
    r.candidates[0].rooms[0].polygon[0].x = NaN
    expect(() => planToDxf(r, r.candidates[0])).toThrow(/invalid number/)
  })

  it('still exports a plan without wall outlines', () => {
    const r = result()
    r.candidates[0].wall_outlines = []
    expect(count(read(planToDxf(r, r.candidates[0])), 8, 'A-WALL-EXTR')).toBeGreaterThan(3)
  })
})
