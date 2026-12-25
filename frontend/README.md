# eArchitect frontend

React 19 + Vite + Tailwind 4. Draw an irregular plot, list the rooms you need, and get
architect-style floor plans from the layout engine, then estimate the cost.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # vitest
npm run lint
npm run build
```

Start the services first (engine on :8000, estimator on :8002):

```bash
# engine
cd ../../eArchitect-engine && python -m app.main
# estimator
cd ../estimator && python -m uvicorn app.main:app --port 8002
```

The browser only calls same-origin `/engine/*` and `/estimator/*`; the Vite dev/preview server
forwards them (see `vite.config.js`, targets set with `ENGINE_PROXY_TARGET` / `ESTIMATOR_PROXY_TARGET`,
see `.env.example`). No CORS configuration is needed. For a production build put the same two
prefixes behind your reverse proxy, or set `VITE_ENGINE_URL` / `VITE_ESTIMATOR_URL`.

## Structure

| Path | What |
|---|---|
| `src/api/` | fetch client (timeouts, cancellation, normalised errors), engine + estimator calls, response validation |
| `src/lib/` | geometry, validation (mirrors the engine's limits), presets, message text, exports |
| `src/state/` | project reducer, local project store (sanitises everything it reads), generate hook |
| `src/components/` | plot editor, programme form, layout viewer (SVG), 3D view, results, estimate panel |
| `src/pages/` | projects list, project editor (Plot → Rooms → Layouts → Cost), quick estimate |

## Look and flow

- The editor leads through four steps. Each one can be opened at any time; the marks show what is ready and what needs attention.
  Rarely needed settings (exact corners, room dimensions, entrance width) are folded away.
- The theme is light. Its four colour families are defined in `src/index.css` (`@theme`): `ash` for surfaces and text, `clay` for actions,
  `sand` for highlights and warnings, `plum` for headings and information. Red is kept for errors. The drawings take their colours from
  `src/lib/theme.js`, because an exported SVG or PNG has no stylesheet.
- "Will it fit?" on the Rooms step is a rough estimate made in the browser (`src/lib/summary.js`); the engine decides.

## Two floors

"Floors" on the Rooms step splits the programme: living, dining, kitchen, one bedroom and one toilet stay downstairs, and each room row
has a "Floor" choice. The staircase is then always planned. On the Layouts step a floor switch shows one floor at a time; editing works on
the floor shown, exports of the drawing are per floor, and DXF and JSON hold the whole house. In 3D the first floor stands on the ground
floor, with the terrace on the open part of the slab. `src/lib/floors.js` holds the rules for rooms and floors.

## Cost estimate

The estimate covers structure and masonry, finishes, doors and windows, painting, plumbing, electrical work, foundation, stairs and
parapets, and labour, for every floor. What it leaves out (land, approvals, furniture and so on) is listed under the figures. All rates and
the labour share can be overridden on screen; they are kept in the browser.

## 3D view and assembly animation

A newly generated plan is put together on screen: the plot is set out, then floors, wall pieces, doors and windows and
furniture come in from the left and the right and settle exactly where the plan has them. It ends as a 3D model that can
be turned, zoomed and looked into room by room. "2D plan" turns it back into the drawing; editing and exports use the
drawing. It is a presentation of the finished plan: the engine does not build layouts in steps.

| Path | What |
|---|---|
| `src/lib/scene/model.js` | what the model is made of, from the engine's geometry (heights are added here; a plan has none) |
| `src/lib/scene/timeline.js` | when each piece sets off, from which side, and where it is at any moment |
| `src/lib/scene/quality.js` | what the device can draw: `high`, `medium`, `low` (no shadows) or `none` |
| `src/components/scene/` | three.js meshes and viewer, the 3D component, the 2D fallback animation |
| `src/components/PlanStage.jsx` | chooses between 3D and drawing, and plays the assembly once per option |

- `three` is loaded only when a 3D view is wanted (about 160 kB gzipped).
- Frames are drawn only while something moves and the view is on screen. Boxes are instanced; a device that is too slow loses shadows.
- Without WebGL 2 the drawing assembles itself instead. With "reduce motion" switched on, nothing moves.
- To change the animation, change `PHASES` in `timeline.js`; 2D and 3D both follow it.

## Changing a plan

"Edit plan" on the Layouts step: drag a wall by its handle (or focus it, use the arrow keys and Enter),
choose rooms to lock or swap, and let the engine rearrange the unlocked ones. Undo/redo with Ctrl+Z / Ctrl+Y.
The engine checks every change; a plan that breaks a rule is shown with its problems.
The plan on the screen is saved with the project and opens again without a new generation.

## Exports

PNG, SVG, PDF (print), JSON and DXF. The DXF is R12 ASCII, one unit = 1 mm, with AIA layer names
(`A-WALL-EXTR`, `A-DOOR`, `A-GLAZ`, `A-FURN`, `A-FLOR-STRS`, `C-PROP` ...). `A-AREA` (room outlines on the
wall axes) is switched off when the file opens. `L-SITE` holds the driveway, the path to the entrance and
the garden, which `src/lib/site.js` works out from the plan.

## Notes

- Projects are saved in the browser (localStorage), with JSON import/export. There is **no login**:
  accounts need a backend, and a client-only login would give no real protection.
- Coordinates are metres with north up; room areas are entered in sq ft (the engine's contract).
- The estimator has built-in rates for **Nagpur** only; for other places, enter local rates on the Cost step.
- Layout generation takes 5-30 s depending on the plot and the computer, and two floors about 25-40 s. A change to a plan takes a few
  seconds; "Regenerate the rest" can take longer.
