import os
import socket
from pathlib import Path
from typing import Annotated

import typer
from dotenv import load_dotenv
from rich.console import Console
from telemetry import TelemetryPacketError
from typer import Exit, Typer

from .converter import convert_file
from .recorder import TelemetryRecorder

load_dotenv()

app = Typer()
console = Console()


def _env(name: str, default: str) -> str:
    return os.getenv(name, default)


def _get_local_ip() -> str:
    # A UDP connect only selects a route; it does not send any packets.
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        try:
            sock.connect(("192.0.2.1", 80))
            return sock.getsockname()[0]
        except OSError:
            return socket.gethostbyname(socket.gethostname())


@app.command(name="record")
def record_command() -> None:
    """Record incoming UDP telemetry packets into a .bin file."""
    host = _env("PADDOCK_CLI_UDP_HOST", "0.0.0.0")
    port = int(_env("PADDOCK_CLI_UDP_PORT", "20777"))
    data_dir = Path(_env("PADDOCK_CLI_DATA_DIR", "data"))

    recorder = TelemetryRecorder(host, port, data_dir)
    try:
        output_path = recorder.start()
    except OSError as exc:
        console.print(f"[bold red]✗[/] Could not bind {host}:{port} — {exc}")
        raise Exit(code=1)

    _, bound_port = recorder.address
    console.print(f"[bold red]●[/] Listening on [cyan]{_get_local_ip()}:{bound_port}[/]")
    console.print(f" [grey58]Writing packets to [cyan]{output_path}[/] — press [cyan]Ctrl+C[/] to stop.[/]")

    total_bytes = 0

    def callback(bytes_recorded: int | None) -> None:
        if bytes_recorded is not None:
            nonlocal total_bytes
            total_bytes += bytes_recorded
            console.print(f"[grey58]Recorded [cyan]{bytes_recorded}[/] bytes ({total_bytes} total).[/]", end="\r")

    try:
        recorder.run(callback)

    except KeyboardInterrupt:
        console.print("\n[grey58]Interrupted — stopping.[/]")
    finally:
        recorder.close()

    stats = recorder.stats
    console.print(
        f"\n[bold green]✔[/] Recorded [cyan]{stats.packets}[/] packet(s), "
        f"[cyan]{stats.bytes}[/] bytes → [cyan]{output_path}[/]"
    )


@app.command(name="convert")
def convert_command(
    input_path: Annotated[
        Path,
        typer.Argument(exists=True, dir_okay=False, help="Recorded .bin file produced by the record command."),
    ],
    output_path: Annotated[
        Path | None,
        typer.Option("--output", "-o", help="Destination .jsonl file (default: input path with a .jsonl suffix)."),
    ] = None,
) -> None:
    """Convert a recorded .bin file into JSON Lines (.jsonl) for analysis."""
    destination = output_path if output_path is not None else input_path.with_suffix(".jsonl")

    try:
        stats = convert_file(input_path, destination)
    except TelemetryPacketError as exc:
        console.print(f"[bold red]✗[/] Could not convert {input_path} — {exc}")
        raise Exit(code=1)
    except OSError as exc:
        console.print(f"[bold red]✗[/] Could not write {destination} — {exc}")
        raise Exit(code=1)

    console.print(f"[bold green]✔[/] Converted [cyan]{stats.packets}[/] packet(s) → [cyan]{destination}[/]")
    if stats.errors:
        console.print(f" [yellow]![/] Skipped [cyan]{stats.errors}[/] malformed datagram(s).")
    if stats.truncated:
        console.print(" [yellow]![/] Recording ends mid-datagram; the trailing packet was dropped.")


if __name__ == "__main__":
    app()
