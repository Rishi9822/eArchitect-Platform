# eArchitect frontend

React 19 + Vite + Tailwind 4. Draw an irregular plot, list the rooms you need, and get
architect-style floor plans from the layout engine, then estimate the cost.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # vitest (76 tests)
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
| `src/components/` | plot editor, programme form, layout viewer (SVG), results, estimate panel |
| `src/pages/` | projects list, project editor (Plot → Rooms → Layouts → Cost), quick estimate |

## Notes

- Projects are saved in the browser (localStorage), with JSON import/export. There is **no login**:
  accounts need a backend, and a client-only login would give no real protection.
- Coordinates are metres with north up; room areas are entered in sq ft (the engine's contract).
- The estimator currently has rates for **Nagpur** only.
- Layout generation can take up to ~15 s (a few seconds more when the programme has to be reduced).
