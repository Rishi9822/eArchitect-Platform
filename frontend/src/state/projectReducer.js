import { floorCount, joinFloors, splitFloors, usualFloor } from '../lib/floors.js'
import { LIMITS } from '../lib/limits.js'
import { PROGRAMME_PRESETS, PLOT_PRESETS, room } from '../lib/presets.js'
import { ROOM_TYPES } from '../lib/limits.js'

export function projectReducer(state, action) {
  switch (action.type) {
    case 'load':
      return action.project
    case 'rename':
      return { ...state, name: action.name.slice(0, 80) }
    case 'plot/setPoints':
      return { ...state, plot: { ...state.plot, points: action.points.slice(0, LIMITS.MAX_PLOT_VERTICES) } }
    case 'plot/movePoint':
      return {
        ...state,
        plot: {
          ...state.plot,
          points: state.plot.points.map((p, i) => (i === action.index ? { x: action.x, y: action.y } : p)),
        },
      }
    case 'plot/insertPoint': {
      if (state.plot.points.length >= LIMITS.MAX_PLOT_VERTICES) return state
      const points = [...state.plot.points]
      points.splice(action.index, 0, { x: action.x, y: action.y })
      return { ...state, plot: { ...state.plot, points } }
    }
    case 'plot/removePoint': {
      if (state.plot.points.length <= LIMITS.MIN_PLOT_VERTICES) return state
      return { ...state, plot: { ...state.plot, points: state.plot.points.filter((_, i) => i !== action.index) } }
    }
    case 'plot/preset': {
      const preset = PLOT_PRESETS.find((p) => p.id === action.id)
      if (!preset) return state
      return { ...state, plot: { ...state.plot, points: preset.points.map((p) => ({ ...p })) } }
    }
    case 'plot/set':
      return { ...state, plot: { ...state.plot, ...action.patch } }
    case 'rooms/add': {
      if (state.rooms.length >= LIMITS.MAX_ROOM_ENTRIES) return state
      const t = ROOM_TYPES.find((x) => x.value === (action.roomType ?? 'bedroom')) ?? ROOM_TYPES[0]
      const floor = floorCount(state.preferences) === 2 && usualFloor(t.value) === 1 ? { floor: 1 } : {}
      return { ...state, rooms: [...state.rooms, room(t.value, 1, t.defaultArea, floor)] }
    }
    case 'rooms/update': {
      const change = (r) => {
        const next = { ...r, ...action.patch }
        return next.type === 'parking' && next.floor ? { ...next, floor: 0 } : next   // a car stays downstairs
      }
      return { ...state, rooms: state.rooms.map((r) => (r.key === action.key ? change(r) : r)) }
    }
    case 'rooms/remove':
      return { ...state, rooms: state.rooms.filter((r) => r.key !== action.key) }
    case 'rooms/preset': {
      const preset = PROGRAMME_PRESETS.find((p) => p.id === action.id)
      if (!preset) return state
      const rooms = preset.build()
      return { ...state, rooms: floorCount(state.preferences) === 2 ? splitFloors(rooms) : rooms }
    }
    case 'floors/set': {
      if (action.value === floorCount(state.preferences)) return state
      const two = action.value === 2
      return {
        ...state,
        rooms: two ? splitFloors(state.rooms) : joinFloors(state.rooms),
        preferences: { ...state.preferences, floors: two ? 2 : 1 },
      }
    }
    case 'entrance/set':
      return { ...state, entrance: { ...state.entrance, ...action.patch } }
    case 'preferences/set':
      return { ...state, preferences: { ...state.preferences, ...action.patch } }
    case 'plan/save': {
      // Reopening a plan saves the same one again: that is not a change of the project.
      const same = JSON.stringify(state.savedPlan) === JSON.stringify(action.plan)
      return same ? state : { ...state, savedPlan: action.plan }
    }
    case 'candidateCount':
      return { ...state, candidateCount: action.value }
    default:
      return state
  }
}
