// Colours of the drawings. They are plain values, not CSS classes, because an
// exported SVG or PNG has no stylesheet. The families are the ones in index.css.
export const DRAWING = Object.freeze({
  paper: '#ffffff',
  halo: '#ffffff',
  grid: '#eef0ee',
  gridMajor: '#dde2de',
  plotFill: '#f6f7f5',
  plotLine: '#77887b',
  garden: '#e6efe0',
  gardenText: '#4f6b45',
  paving: '#ebe6d2',
  pavingLine: '#c9bf92',
  setback: '#92a095',
  text: '#1d1617',
  textMuted: '#47524a',
  wallOuter: '#1d1617',
  wallInner: '#74585b',
  furniture: '#77887b',
  door: '#978835',
  window: '#3d7f91',
  entrance: '#894d43',
  accent: '#ab6054',
  accentStrong: '#673932',
  road: '#978835',
  problem: '#b91c1c',
})

export const ZONE_COLORS = Object.freeze({
  public: '#d7cc8e',
  private: '#bda8aa',
  service: '#a3b5a8',
  parking: '#c4c9c5',
  circulation: '#e9e2e3',
})
