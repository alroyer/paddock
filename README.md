# Paddock

Capture, convert, and explore **F1 26** UDP telemetry.

Paddock is a small [uv workspace](https://docs.astral.sh/uv/) monorepo made of three packages:

| Package | Path | What it does |
| --- | --- | --- |
| [telemetry](libs/telemetry) | `libs/telemetry` | Python data structures and a decoder for the F1 26 UDP telemetry protocol |
| [paddock-cli](apps/paddock-cli) | `apps/paddock-cli` | CLI that records raw UDP datagrams to a `.bin` file and converts recordings to JSON Lines |
| [paddock-web](apps/paddock-web) | `apps/paddock-web` | React + TypeScript prototype that explores recorded telemetry entirely in the browser |

The intended data flow:

```
F1 26 ──UDP──▶ paddock-cli record (.bin) ──▶ paddock-cli convert (.jsonl) ──▶ paddock-web
```

## Requirements

- Python ≥ 3.15 and [uv](https://docs.astral.sh/uv/)
- Node.js (for the web app only)

## Quick start

From the repository root:

```bash
uv sync
```

Record a session (the game must send its UDP telemetry to this machine, port `20777` by default):

```bash
uv run paddock-cli record
# ● Listening on 192.168.x.x:20777 — press Ctrl+C to stop.
```

Convert the recording to JSON Lines:

```bash
uv run paddock-cli convert data/telemetry_2026-01-01_12-00-00.bin
```

Explore it in the browser:

```bash
cd apps/paddock-web
npm install
npm run dev
```

Then drop the `.jsonl` file into the web app. No server is involved: parsing happens in a Web Worker.

## Layout

```
apps/
  paddock-cli/   # record + convert commands (Typer)
  paddock-web/   # telemetry explorer (React + Vite)
libs/
  telemetry/      # F1 26 UDP packet structures and decoder
docs/            # reference material on the F1 26 telemetry output
```

## Development

```bash
uv sync --group dev   # install dev dependencies (pytest, ruff)
uv run pytest          # run the Python tests
uv run ruff check .   # lint
```

The web app has its own checks (`npm run build`, `npm run lint`, `npm test`) — see [apps/paddock-web/README.md](apps/paddock-web/README.md).

## License

Apache-2.0 — see [LICENSE](LICENSE).