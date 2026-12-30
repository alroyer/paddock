# paddock-cli

CLI to record F1 26 UDP telemetry and convert recordings into JSON Lines for analysis.

Built with [Typer](https://typer.tiangolo.com/) on top of the [telemetry](../../libs/telemetry) decoder library.

## Install

From the repository root:

```bash
uv sync
```

This exposes the `paddock-cli` command (via `uv run paddock-cli ...`).

## Commands

### `record` — capture UDP telemetry

Listens for incoming UDP datagrams and appends every raw datagram to a timestamped `.bin` file:

```bash
uv run paddock-cli record
# ● Listening on 192.168.x.x:20777
# Writing packets to data/telemetry_2026-01-01_12-00-00.bin — press Ctrl+C to stop.
```

Stop with `Ctrl+C`; the command prints the number of packets and bytes recorded.

In F1 26, enable UDP telemetry in the game settings and point it at this machine's IP address and port (the game's default port is `20777`).

### `convert` — turn a recording into JSON Lines

```bash
uv run paddock-cli convert data/telemetry_2026-01-01_12-00-00.bin
# ✔ Converted 12345 packet(s) → data/telemetry_2026-01-01_12-00-00.jsonl
```

Each line of the output is one decoded packet:

```json
{"packet_id":6,"packet_name":"CAR_TELEMETRY","header":{...},"payload":{...}}
```

Malformed datagrams are skipped and counted; a recording that ends mid-datagram is reported as truncated. Use `--output` / `-o` to choose the destination file.

## Configuration

Environment variables (also readable from a `.env` file at the repository root — see [.env.examples](../../.env.examples)):

| Variable | Default | Meaning |
| --- | --- | --- |
| `PADDOCK_CLI_UDP_HOST` | `0.0.0.0` | Address the recorder binds to |
| `PADDOCK_CLI_UDP_PORT` | `20777` | UDP port the recorder binds to |
| `PADDOCK_CLI_DATA_DIR` | `data` | Directory where recordings are written |

## Tests

```bash
uv run pytest
```