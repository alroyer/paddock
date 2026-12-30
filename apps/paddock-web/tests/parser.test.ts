import assert from 'node:assert/strict'
import test from 'node:test'
import { TelemetryAccumulator } from '../src/telemetry/parser.ts'

function packet(header, payload) {
  return { header, payload }
}

function telemetry(speed = 100) {
  return {
    car_telemetry_data: [
      {
        car_index: 0,
        speed,
        throttle: 0.5,
        brake: 0.25,
        brakes_temperature: [10, 20, 30, 40],
        tyres_inner_temperature: [80, 81, 82, 83],
      },
    ],
  }
}

function header(overrides = {}) {
  return {
    session_uid: 42,
    overall_frame_identifier: 10,
    frame_identifier: 1,
    session_time: 10,
    player_car_index: 0,
    ...overrides,
  }
}

test('normalizes F1 26 fields and motion units', () => {
  const accumulator = new TelemetryAccumulator()
  const carHeader = header({ session_time: 12.5 })
  const laterHeader = header({ session_time: 99 })

  accumulator.add(
    'PARTICIPANTS',
    packet(
      {},
      {
        num_active_cars: 1,
        participants: [
          {
            car_index: 0,
            name: 'Driver',
            race_number: 7,
            ai_controlled: 1,
          },
        ],
      },
    ),
    1,
  )
  accumulator.add('CAR_TELEMETRY', packet(carHeader, telemetry()), 2)
  accumulator.add(
    'MOTION',
    packet(laterHeader, {
      car_motion_data: [
        {
          car_index: 0,
          g_force_longitudinal: 1500,
          g_force_lateral: -2000,
          g_force_vertical: 500,
        },
      ],
    }),
    3,
  )
  accumulator.add(
    'MOTION_EX',
    packet(laterHeader, { suspension_acceleration: [1, 2, 3, 4] }),
    4,
  )

  const dataset = accumulator.finish('session.jsonl', 4, 4, 0)
  assert.equal(dataset.drivers.length, 1)
  assert.equal(dataset.drivers[0].aiControlled, true)
  assert.equal(dataset.drivers[0].raceNumber, 7)
  assert.equal(dataset.samples.length, 1)

  const sample = dataset.samples[0]
  assert.equal(sample.time, 12.5)
  assert.equal(sample.brakeTemperature, 25)
  assert.equal(sample.gLongitudinal, 1.5)
  assert.equal(sample.gLateral, -2)
  assert.equal(sample.gVertical, 0.5)
  assert.equal(sample.suspensionAcceleration, 2.5)
})

test('separates frames during a flashback despite a repeated frame_identifier', () => {
  const accumulator = new TelemetryAccumulator()
  const addFrame = (overall, frame, time, speed) => {
    accumulator.add(
      'CAR_TELEMETRY',
      packet(header({ overall_frame_identifier: overall, frame_identifier: frame, session_time: time }), telemetry(speed)),
      overall,
    )
  }

  addFrame(10, 1, 10, 100)
  addFrame(11, 1, 5, 200)
  addFrame(12, 2, 15, 300)

  const dataset = accumulator.finish('flashback.jsonl', 3, 3, 0)
  assert.equal(dataset.samples.length, 3)
  assert.deepEqual(
    dataset.samples.map((sample) => sample.frame).sort((a, b) => a - b),
    [10, 11, 12],
  )
  assert.deepEqual(
    dataset.samples.map((sample) => sample.speed).sort((a, b) => a - b),
    [100, 200, 300],
  )
  assert.equal(dataset.samples.find((sample) => sample.frame === 11).time, 5)
})

test('uses a numeric session_uid to avoid merging sessions', () => {
  const accumulator = new TelemetryAccumulator()
  accumulator.add(
    'CAR_TELEMETRY',
    packet(header({ session_uid: 42 }), telemetry(100)),
    1,
  )
  accumulator.add(
    'CAR_TELEMETRY',
    packet(header({ session_uid: 43, session_time: 20 }), telemetry(200)),
    2,
  )

  const dataset = accumulator.finish('sessions.jsonl', 2, 2, 0)
  assert.equal(dataset.samples.length, 2)
  assert.deepEqual(dataset.samples.map((sample) => sample.speed).sort((a, b) => a - b), [100, 200])
})

test('extracts world positions from motion packets', () => {
  const accumulator = new TelemetryAccumulator()
  accumulator.add(
    'PARTICIPANTS',
    packet(
      {},
      {
        num_active_cars: 1,
        participants: [{ car_index: 0, name: 'Driver', race_number: 7 }],
      },
    ),
    1,
  )
  accumulator.add('CAR_TELEMETRY', packet(header(), telemetry()), 2)
  accumulator.add(
    'MOTION',
    packet(header(), {
      car_motion_data: [
        {
          car_index: 0,
          world_position_x: 120.5,
          world_position_y: -45.25,
          world_position_z: 8.125,
        },
      ],
    }),
    3,
  )

  const dataset = accumulator.finish('positions.jsonl', 3, 3, 0)
  assert.equal(dataset.samples.length, 1)
  const sample = dataset.samples[0]
  assert.equal(sample.worldX, 120.5)
  assert.equal(sample.worldY, -45.25)
  assert.equal(sample.worldZ, 8.125)
})

test('leaves world positions null when motion data is missing', () => {
  const accumulator = new TelemetryAccumulator()
  accumulator.add(
    'PARTICIPANTS',
    packet(
      {},
      {
        num_active_cars: 1,
        participants: [{ car_index: 0, name: 'Driver', race_number: 7 }],
      },
    ),
    1,
  )
  accumulator.add('CAR_TELEMETRY', packet(header(), telemetry()), 2)

  const dataset = accumulator.finish('no-motion.jsonl', 2, 2, 0)
  const sample = dataset.samples[0]
  assert.equal(sample.worldX, null)
  assert.equal(sample.worldY, null)
  assert.equal(sample.worldZ, null)
})

test('accepts car_number when race_number is absent', () => {
  const accumulator = new TelemetryAccumulator()
  accumulator.add(
    'PARTICIPANTS',
    packet(
      {},
      {
        num_active_cars: 1,
        participants: [{ car_index: 0, name: 'Driver', car_number: 9 }],
      },
    ),
    1,
  )

  const dataset = accumulator.finish('participant.jsonl', 1, 1, 0)
  assert.equal(dataset.drivers[0].raceNumber, 9)
})
