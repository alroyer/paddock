"""Tests for re-framing an unframed recording buffer into datagrams."""

import struct

import pytest
from telemetry import (
    PACKET_SIZES,
    PacketId,
    TruncatedPacketError,
    UnknownPacketIdError,
    decode_packet,
    iter_datagrams,
)

# Datagram sizes documented by the F1 26 UDP specification (header included).
SPEC_SIZES = {
    PacketId.MOTION: 1325,
    PacketId.SESSION: 926,
    PacketId.LAP_DATA: 1399,
    PacketId.EVENT: 45,
    PacketId.PARTICIPANTS: 1470,
    PacketId.CAR_SETUPS: 1233,
    PacketId.CAR_TELEMETRY: 1448,
    PacketId.CAR_STATUS: 1445,
    PacketId.FINAL_CLASSIFICATION: 1134,
    PacketId.LOBBY_INFO: 1062,
    PacketId.CAR_DAMAGE: 1133,
    PacketId.SESSION_HISTORY: 1460,
    PacketId.TYRE_SETS: 231,
    PacketId.MOTION_EX: 273,
    PacketId.TIME_TRIAL: 104,
    PacketId.LAP_POSITIONS: 1231,
    PacketId.CAR_TELEMETRY_2: 269,
}

HEADER_FORMAT = struct.Struct("<HBBBBBQfIIBB")


def make_datagram(packet_id: PacketId) -> bytes:
    """Build a zero-filled datagram of the specification size for the given packet."""
    header = HEADER_FORMAT.pack(2026, 26, 1, 0, 1, packet_id.value, 1, 0.0, 0, 0, 0, 255)
    return header + b"\x00" * (PACKET_SIZES[packet_id] - len(header))


def test_packet_sizes_match_the_specification() -> None:
    assert PACKET_SIZES == SPEC_SIZES


def test_iter_datagrams_splits_a_mixed_recording() -> None:
    recording = b"".join(
        make_datagram(pid) for pid in (PacketId.MOTION, PacketId.EVENT, PacketId.TYRE_SETS, PacketId.MOTION)
    )

    datagrams = list(iter_datagrams(recording))

    assert [len(d) for d in datagrams] == [1325, 45, 231, 1325]
    assert [decode_packet(d).packet_id for d in datagrams] == [
        PacketId.MOTION,
        PacketId.EVENT,
        PacketId.TYRE_SETS,
        PacketId.MOTION,
    ]


def test_iter_datagrams_accepts_bytearray_and_memoryview() -> None:
    recording = make_datagram(PacketId.TIME_TRIAL) * 2

    assert len(list(iter_datagrams(bytearray(recording)))) == 2
    assert len(list(iter_datagrams(memoryview(recording)))) == 2


def test_iter_datagrams_empty_buffer_yields_nothing() -> None:
    assert list(iter_datagrams(b"")) == []


def test_iter_datagrams_truncated_tail_raises() -> None:
    recording = make_datagram(PacketId.MOTION) + b"\x00" * 10
    with pytest.raises(TruncatedPacketError):
        list(iter_datagrams(recording))


def test_iter_datagrams_unknown_packet_id_raises() -> None:
    header = HEADER_FORMAT.pack(2026, 26, 1, 0, 1, 99, 0, 0.0, 0, 0, 0, 255)
    with pytest.raises(UnknownPacketIdError):
        list(iter_datagrams(header + b"\x00" * 64))
