"""Convert recorded telemetry .bin files into JSON Lines (.jsonl)."""

import json
from dataclasses import asdict
from pathlib import Path

from telemetry import (
    DecodedPacket,
    TelemetryPacketError,
    TruncatedPacketError,
    decode_packet,
    iter_datagrams,
)


class ConversionStats:
    """Counters for the packets converted from a recording."""

    def __init__(self) -> None:
        self.packets = 0
        self.errors = 0
        self.truncated = False


def _to_jsonable(value: object) -> object:
    """Convert decoded telemetry values into JSON-serializable ones (bytes become hex)."""
    if isinstance(value, (bytes, bytearray, memoryview)):
        return bytes(value).hex()
    if isinstance(value, dict):
        return {key: _to_jsonable(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_to_jsonable(item) for item in value]
    return value


def _packet_record(packet: DecodedPacket) -> dict[str, object]:
    """Build the JSON object written as one line of the .jsonl output."""
    return {
        "packet_id": packet.packet_id.value,
        "packet_name": packet.packet_id.name,
        "header": asdict(packet.header),
        "payload": _to_jsonable(packet.payload),
    }


def convert_file(input_path: Path, output_path: Path) -> ConversionStats:
    """Convert a recorded .bin file into a JSON Lines file with one packet per line.

    Malformed datagrams are counted and skipped; a recording that ends
    mid-datagram is flagged via stats.truncated. Unknown packet IDs raise
    UnknownPacketIdError because the datagram framing can no longer be trusted.
    """
    data = input_path.read_bytes()
    stats = ConversionStats()

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8") as output:
        try:
            for datagram in iter_datagrams(data):
                try:
                    packet = decode_packet(datagram)
                except TelemetryPacketError:
                    stats.errors += 1
                    continue
                output.write(json.dumps(_packet_record(packet), ensure_ascii=False, separators=(",", ":")))
                output.write("\n")
                stats.packets += 1
        except TruncatedPacketError:
            stats.truncated = True

    return stats
