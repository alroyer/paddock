# Paddock Web — telemetry prototype

A React + TypeScript + Vite prototype for exploring a local F1 telemetry JSONL recording.

Part of the [paddock](../../README.md) monorepo; it consumes the `.jsonl` files produced by [paddock-cli convert](../../apps/paddock-cli).

## Run

```bash
npm install
npm run dev
```

Open the URL shown by Vite, then select a `.jsonl` file or drag it into the drop zone. No Python service is required for this prototype: the file stays in the browser and is analyzed in a Web Worker.

## Displayed data

- `CAR_TELEMETRY`: speed, throttle, brake, steering, engine speed, and DRS.
- `MOTION`: longitudinal, lateral, and vertical G forces.
- `MOTION_EX`: the average of the four raw suspension acceleration values for the player’s car, without unit conversion.
- `PARTICIPANTS`: names, numbers, and car indices.

Packets are grouped by `overall_frame_identifier` (with `frame_identifier` as a fallback), session, and car index. This prevents frames from being merged when the game rewinds. G forces are converted from UDP milli-g values (`value / 1000`). The speed, pedal, and G charts each have a table view, a tooltip, and keyboard navigation. The button in the top-right corner switches themes.

Select one or more drivers using the checkboxes. With multiple drivers, choose a metric in the comparison view: each driver gets its own line on one shared chart, with shared time and value scales. A table also summarizes the latest values.

## Performance

The file can be several hundred MB. The worker reads it in chunks, ignores irrelevant packets before calling `JSON.parse`, and retains only normalized samples. The interface does not load the entire file into a single JavaScript string.

Charts display at most 1,200 sampled points, preserving extrema and endpoints as far as the limit allows to preserve the shape of the curves. Statistics, latest values, and tables always use the complete raw data. Tables are paginated at 200 rows to limit the number of DOM elements. A message clearly indicates when a chart is sampled.

While analyzing, the “Cancel import” button stops the worker and resets progress. If a recording was already displayed, it remains available; otherwise, the interface returns to the import screen.

## Checks

```bash
npm run build
npm run lint
npm test
```

Tests use the built-in Node.js test runner and cover F1 26 parsing, flashbacks, session identifiers, and chart sampling.

The planned FastAPI/UDP service for the broader application is not included in this prototype.
