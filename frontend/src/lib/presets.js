import { LIMITS } from './limits.js'

const pts = (...pairs) => pairs.map(([x, y]) => ({ x, y }))

export const PLOT_PRESETS = Object.freeze([
  { id: 'rectangle', label: 'Rectangle 20 × 15', points: pts([0, 0], [20, 0], [20, 15], [0, 15]) },
  { id: 'narrow', label: 'Narrow 8 × 30', points: pts([0, 0], [8, 0], [8, 30], [0, 30]) },
  {
    id: 'l-shape',
    label: 'L-shape',
    points: pts([0, 0], [22, 0], [22, 10], [12, 10], [12, 18], [0, 18]),
  },
  {
    id: 't-shape',
    label: 'T-shape',
    points: pts([0, 0], [24, 0], [24, 8], [16, 8], [16, 18], [8, 18], [8, 8], [0, 8]),
  },
  {
    id: 'pentagon',
    label: 'Pentagon',
    points: pts([0, 0], [18, 0], [22, 8], [10, 16], [-2, 8]),
  },
  {
    id: 'trapezoid',
    label: 'Trapezoid',
    points: pts([0, 0], [22, 0], [17, 14], [5, 14]),
  },
  {
    id: 'hexagon',
    label: 'Hexagon',
    points: pts([6, 0], [16, 0], [22, 9], [16, 18], [6, 18], [0, 9]),
  },
  {
    id: 'courtyard-notch',
    label: 'Concave (notch)',
    points: pts([0, 0], [20, 0], [20, 16], [13, 16], [13, 9], [7, 9], [7, 16], [0, 16]),
  },
])

let keySeed = 0
export const newKey = () => {
  keySeed += 1
  return `r${Date.now().toString(36)}${keySeed}`
}

export const room = (type, count, minArea, extra = {}) => ({
  key: newKey(),
  type,
  count,
  min_area: minArea,
  ...extra,
})

export const PROGRAMME_PRESETS = Object.freeze([
  {
    id: '1bhk',
    label: '1 BHK',
    build: () => [
      room('living', 1, 150),
      room('kitchen', 1, 80),
      room('bedroom', 1, 120),
      room('toilet', 1, 40),
    ],
  },
  {
    id: '2bhk',
    label: '2 BHK',
    build: () => [
      room('living', 1, 160),
      room('dining', 1, 90),
      room('kitchen', 1, 80),
      room('bedroom', 2, 120),
      room('toilet', 2, 40),
    ],
  },
  {
    id: '3bhk',
    label: '3 BHK',
    build: () => [
      room('living', 1, 180),
      room('dining', 1, 100),
      room('kitchen', 1, 90),
      room('master_bedroom', 1, 150),
      room('bedroom', 2, 120),
      room('toilet', 3, 40),
    ],
  },
])

export function defaultProject(name = 'Untitled project') {
  const now = new Date().toISOString()
  return {
    id: `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    name,
    createdAt: now,
    updatedAt: now,
    plot: {
      points: PLOT_PRESETS[2].points.map((p) => ({ ...p })),
      roadSide: 'south',
      setback: 1.5,
    },
    rooms: PROGRAMME_PRESETS[1].build(),
    entrance: { side: 'front', width: 1.2 },
    preferences: {
      parking: false,
      ventilation_priority: true,
      natural_light_priority: true,
      staircase: true,
      vastu: false,
    },
    savedPlan: null,
    candidateCount: LIMITS.MAX_CANDIDATES,
  }
}
