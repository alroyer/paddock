import type { Driver, TelemetryDataset, TelemetrySample } from './types'

export const RELEVANT_PACKETS = new Set([
  'CAR_TELEMETRY',
  'CAR_STATUS',
  'MOTION',
  'MOTION_EX',
  'PARTICIPANTS',
])

type JsonRecord = Record<string, unknown>

type MotionValues = {
  gLongitudinal: number
  gLateral: number
  gVertical: number
  worldX: number | null
  worldY: number | null
  worldZ: number | null
}

// ERS state for one car, from the CAR_STATUS packet. Energy values stay in
// joules here; the chart layer converts them to megajoules.
type ErsValues = {
  storeEnergy: number | null
  deployMode: number | null
  harvestedMguk: number | null
  harvestedMguh: number | null
  harvestLimitPerLap: number | null
  deployedThisLap: number | null
}

type FrameAccumulator = {
  frame: number
  telemetry: Map<number, TelemetrySample>
  motion: Map<number, MotionValues>
  suspensionAcceleration: Map<number, number>
  ers: Map<number, ErsValues>
}

function asRecord(value: unknown): JsonRecord | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null
  }
  return value as JsonRecord
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function numberOrZero(value: unknown): number {
  return finiteNumber(value) ?? 0
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

function sessionUidOf(value: unknown): string {
  if (typeof value === 'string' && value.trim() !== '') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (typeof value === 'bigint') return String(value)
  return ''
}

function average(value: unknown): number | null {
  const values = asArray(value)
    .map(finiteNumber)
    .filter((entry): entry is number => entry !== null)
  if (values.length === 0) return null
  return values.reduce((sum, entry) => sum + entry, 0) / values.length
}

function gValue(value: unknown): number {
  // The F1 2026 UDP packet stores signed G forces as int16 milli-g values.
  return numberOrZero(value) / 1000
}

function carIndexOf(entry: JsonRecord, fallback: number): number | null {
  const carIndex = finiteNumber(entry.car_index)
  const index = carIndex ?? fallback
  return Number.isInteger(index) && index >= 0 && index < 24 ? index : null
}

export function packetNameFromLine(line: string): string | null {
  const match = /"packet_name"\s*:\s*"([A-Z0-9_]+)"/.exec(line)
  return match?.[1] ?? null
}

export class TelemetryAccumulator {
  private frames = new Map<string, FrameAccumulator>()
  private drivers = new Map<number, Driver>()
  private activeCars: number | null = null
  private playerCarIndex: number | null = null

  add(name: string, value: unknown, lineNumber: number): void {
    const root = asRecord(value)
    if (!root) return

    const header = asRecord(root.header) ?? {}
    const payload = asRecord(root.payload) ?? root
    const playerCarIndex = finiteNumber(header.player_car_index)
    if (
      playerCarIndex !== null &&
      Number.isInteger(playerCarIndex) &&
      playerCarIndex >= 0 &&
      playerCarIndex < 24
    ) {
      this.playerCarIndex = playerCarIndex
    }

    if (name === 'PARTICIPANTS') {
      this.addParticipants(payload)
      return
    }

    // overall_frame_identifier keeps increasing during flashbacks, unlike
    // frame_identifier. Use it to avoid merging a flashback with a later frame.
    const frameNumber =
      finiteNumber(header.overall_frame_identifier) ??
      finiteNumber(header.frame_identifier) ??
      lineNumber
    const time = finiteNumber(header.session_time) ?? frameNumber / 60
    const sessionUid = sessionUidOf(header.session_uid)
    const key = `${sessionUid}:${frameNumber}`
    let frame = this.frames.get(key)
    if (!frame) {
      frame = {
        frame: frameNumber,
        telemetry: new Map(),
        motion: new Map(),
        suspensionAcceleration: new Map(),
        ers: new Map(),
      }
      this.frames.set(key, frame)
    }

    if (name === 'CAR_TELEMETRY') this.addTelemetry(frame, payload, time)
    if (name === 'CAR_STATUS') this.addCarStatus(frame, payload)
    if (name === 'MOTION') this.addMotion(frame, payload)
    if (name === 'MOTION_EX') this.addMotionEx(frame, payload, playerCarIndex)
  }

  finish(
    sourceName: string,
    linesRead: number,
    relevantPackets: number,
    parseErrors: number,
  ): TelemetryDataset {
    const samples: TelemetrySample[] = []
    const allowedCarIndices = new Set(this.drivers.keys())

    for (const [key, frame] of this.frames) {
      for (const sample of frame.telemetry.values()) {
        if (allowedCarIndices.size > 0 && !allowedCarIndices.has(sample.carIndex)) {
          continue
        }

        const motion = frame.motion.get(sample.carIndex)
        sample.gLongitudinal = motion?.gLongitudinal ?? 0
        sample.gLateral = motion?.gLateral ?? 0
        sample.gVertical = motion?.gVertical ?? 0
        sample.suspensionAcceleration =
          frame.suspensionAcceleration.get(sample.carIndex) ?? null
        const ers = frame.ers.get(sample.carIndex)
        sample.ersStoreEnergy = ers?.storeEnergy ?? null
        sample.ersDeployMode = ers?.deployMode ?? null
        sample.ersHarvestedThisLapMguk = ers?.harvestedMguk ?? null
        sample.ersHarvestedThisLapMguh = ers?.harvestedMguh ?? null
        sample.ersHarvestLimitPerLap = ers?.harvestLimitPerLap ?? null
        sample.ersDeployedThisLap = ers?.deployedThisLap ?? null
        sample.worldX = motion?.worldX ?? null
        sample.worldY = motion?.worldY ?? null
        sample.worldZ = motion?.worldZ ?? null
        samples.push(sample)
      }
      // Release each frame as soon as its samples have been transferred. This
      // avoids keeping a second full copy of a large recording in memory.
      this.frames.delete(key)
    }

    samples.sort(
      (a, b) => a.time - b.time || a.frame - b.frame || a.carIndex - b.carIndex,
    )

    const drivers = this.drivers.size > 0 ? [...this.drivers.values()] : this.makeDrivers(samples)
    const firstTime = samples[0]?.time ?? 0
    const lastTime = samples[samples.length - 1]?.time ?? firstTime

    return {
      drivers: drivers.sort((a, b) => a.name.localeCompare(b.name)),
      samples,
      playerCarIndex: this.playerCarIndex,
      sourceName,
      linesRead,
      relevantPackets,
      parseErrors,
      durationSeconds: Math.max(0, lastTime - firstTime),
    }
  }

  private addParticipants(payload: JsonRecord): void {
    const participants = asArray(payload.participants)
    const reportedActiveCars = finiteNumber(payload.num_active_cars)
    this.activeCars = reportedActiveCars ?? participants.length
    const nextDrivers = new Map<number, Driver>()

    participants.forEach((value, index) => {
      const participant = asRecord(value)
      if (!participant) return
      const carIndex = carIndexOf(participant, index)
      const name = stringOrNull(participant.name)
      if (carIndex === null || !name) return
      if (this.activeCars !== null && carIndex >= this.activeCars) return

      nextDrivers.set(carIndex, {
        carIndex,
        name,
        raceNumber: finiteNumber(participant.race_number ?? participant.car_number),
        teamId: finiteNumber(participant.team_id),
        aiControlled:
          participant.ai_controlled === true || finiteNumber(participant.ai_controlled) === 1,
      })
    })

    this.drivers = nextDrivers
  }

  private addTelemetry(
    frame: FrameAccumulator,
    payload: JsonRecord,
    time: number,
  ): void {
    asArray(payload.car_telemetry_data).forEach((value, index) => {
      const entry = asRecord(value)
      if (!entry) return
      const carIndex = carIndexOf(entry, index)
      if (carIndex === null) return

      frame.telemetry.set(carIndex, {
        frame: frame.frame,
        time,
        carIndex,
        speed: numberOrZero(entry.speed),
        throttle: numberOrZero(entry.throttle),
        brake: numberOrZero(entry.brake),
        steer: numberOrZero(entry.steer),
        gear: numberOrZero(entry.gear),
        rpm: numberOrZero(entry.engine_rpm),
        drs: numberOrZero(entry.drs),
        gLongitudinal: 0,
        gLateral: 0,
        gVertical: 0,
        suspensionAcceleration: null,
        brakeTemperature:
          average(entry.brakes_temperature) ?? average(entry.brake_temperature),
        tyreTemperature: average(entry.tyres_inner_temperature),
        ersStoreEnergy: null,
        ersDeployMode: null,
        ersHarvestedThisLapMguk: null,
        ersHarvestedThisLapMguh: null,
        ersHarvestLimitPerLap: null,
        ersDeployedThisLap: null,
        worldX: null,
        worldY: null,
        worldZ: null,
      })
    })
  }

  private addCarStatus(frame: FrameAccumulator, payload: JsonRecord): void {
    // One entry per car, ordered by car index — the same convention the other
    // per-car packets use. The entries carry no car_index field, so the array
    // position is the car index.
    asArray(payload.car_status_data).forEach((value, index) => {
      const entry = asRecord(value)
      if (!entry) return
      const carIndex = carIndexOf(entry, index)
      if (carIndex === null) return

      frame.ers.set(carIndex, {
        storeEnergy: finiteNumber(entry.ers_store_energy),
        deployMode: finiteNumber(entry.ers_deploy_mode),
        harvestedMguk: finiteNumber(entry.ers_harvested_this_lap_mguk),
        harvestedMguh: finiteNumber(entry.ers_harvested_this_lap_mguh),
        harvestLimitPerLap: finiteNumber(entry.ers_harvest_limit_per_lap),
        deployedThisLap: finiteNumber(entry.ers_deployed_this_lap),
      })
    })
  }

  private addMotion(frame: FrameAccumulator, payload: JsonRecord): void {
    asArray(payload.car_motion_data).forEach((value, index) => {
      const entry = asRecord(value)
      if (!entry) return
      const carIndex = carIndexOf(entry, index)
      if (carIndex === null) return

      frame.motion.set(carIndex, {
        gLongitudinal: gValue(entry.g_force_longitudinal),
        gLateral: gValue(entry.g_force_lateral),
        gVertical: gValue(entry.g_force_vertical),
        worldX: finiteNumber(entry.world_position_x),
        worldY: finiteNumber(entry.world_position_y),
        worldZ: finiteNumber(entry.world_position_z),
      })
    })
  }

  private addMotionEx(
    frame: FrameAccumulator,
    payload: JsonRecord,
    playerCarIndex: number | null,
  ): void {
    // This packet contains four suspension values for the player's car, not 24 cars.
    const playerIndex = playerCarIndex ?? this.playerCarIndex
    if (playerIndex !== null && playerIndex >= 0 && playerIndex < 24) {
      const acceleration = average(payload.suspension_acceleration)
      if (acceleration !== null) {
        frame.suspensionAcceleration.set(playerIndex, acceleration)
      }
    }

    // Also accept the per-car variant used by older/other packet layouts.
    asArray(payload.car_motion_ex_data).forEach((value, index) => {
      const entry = asRecord(value)
      if (!entry) return
      const carIndex = carIndexOf(entry, index)
      if (carIndex === null) return
      const acceleration = average(entry.suspension_acceleration)
      if (acceleration !== null) {
        frame.suspensionAcceleration.set(carIndex, acceleration)
      }
    })
  }

  private makeDrivers(samples: TelemetrySample[]): Driver[] {
    const carIndices = [...new Set(samples.map((sample) => sample.carIndex))].sort(
      (a, b) => a - b,
    )
    return carIndices.map((carIndex) => ({
      carIndex,
      name: `Voiture ${carIndex + 1}`,
      raceNumber: null,
      teamId: null,
      aiControlled: false,
    }))
  }
}
