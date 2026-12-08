import json
import struct

from paddock_cli import main
from telemetry import PACKET_SIZES, PacketId
from typer.testing import CliRunner

runner = CliRunner()

HEADER_FORMAT = struct.Struct("<HBBBBBQfIIBB")


def make_datagram(packet_id: PacketId) -> bytes:
    """Build a zero-filled datagram of the specification size for the given packet."""
    header = HEADER_FORMAT.pack(2026, 26, 1, 0, 1, packet_id.value, 1, 0.0, 0, 0, 0, 255)
    return header + b"\x00" * (PACKET_SIZES[packet_id] - len(header))


def make_event_datagram() -> bytes:
    """Build a 45-byte EVENT datagram carrying the FTLP (fastest lap) code."""
    header = HEADER_FORMAT.pack(2026, 26, 1, 0, 1, PacketId.EVENT.value, 1, 0.0, 0, 0, 0, 255)
    return header + b"FTLP" + b"\x00" * 12


def test_convert_command_writes_one_json_line_per_packet(tmp_path) -> None:
    recording = tmp_path / "telemetry_fake.bin"
    recording.write_bytes(make_datagram(PacketId.MOTION) + make_event_datagram() + make_datagram(PacketId.TIME_TRIAL))

    result = runner.invoke(main.app, ["convert", str(recording)])

    assert result.exit_code == 0
    output_path = tmp_path / "telemetry_fake.jsonl"
    assert output_path.exists()

    lines = [json.loads(line) for line in output_path.read_text(encoding="utf-8").splitlines()]
    assert [record["packet_name"] for record in lines] == ["MOTION", "EVENT", "TIME_TRIAL"]
    assert [record["packet_id"] for record in lines] == [
        PacketId.MOTION.value,
        PacketId.EVENT.value,
        PacketId.TIME_TRIAL.value,
    ]

    motion = lines[0]
    assert motion["header"]["packet_format"] == 2026
    assert len(motion["payload"]["car_motion_data"]) == 24

    event = lines[1]
    assert event["payload"]["event_string_code"] == b"FTLP".hex()
    assert event["payload"]["event_details"]["event_name"] == "fastest_lap"


def test_convert_command_honours_the_output_option(tmp_path) -> None:
    recording = tmp_path / "session.bin"
    recording.write_bytes(make_datagram(PacketId.TYRE_SETS))
    destination = tmp_path / "nested" / "analysis.jsonl"

    result = runner.invoke(main.app, ["convert", str(recording), "--output", str(destination)])

    assert result.exit_code == 0
    assert destination.exists()
    assert len(destination.read_text(encoding="utf-8").splitlines()) == 1
    assert "Converted 1 packet(s)" in result.stdout


def test_convert_command_reports_a_truncated_tail(tmp_path) -> None:
    recording = tmp_path / "truncated.bin"
    recording.write_bytes(make_datagram(PacketId.MOTION) + b"\x00" * 10)

    result = runner.invoke(main.app, ["convert", str(recording)])

    assert result.exit_code == 0
    assert "mid-datagram" in result.stdout
    lines = (tmp_path / "truncated.jsonl").read_text(encoding="utf-8").splitlines()
    assert len(lines) == 1


def test_convert_command_fails_on_an_unknown_packet_id(tmp_path) -> None:
    recording = tmp_path / "garbage.bin"
    header = HEADER_FORMAT.pack(2026, 26, 1, 0, 1, 99, 0, 0.0, 0, 0, 0, 255)
    recording.write_bytes(header + b"\x00" * 64)

    result = runner.invoke(main.app, ["convert", str(recording)])

    assert result.exit_code == 1
    assert "Could not convert" in result.stdout
