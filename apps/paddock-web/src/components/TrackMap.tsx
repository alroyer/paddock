import { useCallback, useMemo, useState } from 'react'
import type { Driver, TelemetryDataset, TelemetrySample } from '../telemetry/types'
import { formatTime } from '../telemetry/format'
import { DRIVER_COLOR_SLOTS } from './chartConfig'
import { PLAYBACK_SPEEDS, type PlaybackState } from '../hooks/usePlayback'

type TrackMapProps = {
  dataset: TelemetryDataset
  /** Selected drivers, in display order. */
  drivers: Driver[]
  /** Full session time range of the dataset, used by the scrubber. */
  timeRange: [number, number]
  playback: PlaybackState
}

const VIEW_WIDTH = 960
const PAD = 28
const TRAIL_MAX_POINTS = 1500

type WorldPosition = [number, number, number]

function positionOf(sample: TelemetrySample): WorldPosition | null {
  const { worldX, worldY, worldZ } = sample
  if (worldX === null || worldY === null || worldZ === null) return null
  if (
    !Number.isFinite(worldX) ||
    !Number.isFinite(worldY) ||
    !Number.isFinite(worldZ)
  ) {
    return null
  }
  return [worldX, worldY, worldZ]
}

/** Index of the sample closest in time; the array must be sorted by time. */
function nearestSampleIndex(samples: TelemetrySample[], time: number): number {
  let low = 0
  let high = samples.length - 1
  while (low <= high) {
    const middle = Math.floor((low + high) / 2)
    const sampleTime = samples[middle].time
    if (sampleTime < time) low = middle + 1
    else if (sampleTime > time) high = middle - 1
    else return middle
  }
  if (low <= 0) return 0
  if (low >= samples.length) return samples.length - 1
  return Math.abs(samples[low - 1].time - time) <=
    Math.abs(samples[low].time - time)
    ? low - 1
    : low
}

type Projection = {
  /** Which world axis (0=x, 1=y, 2=z) maps to the screen horizontal. */
  horizontal: number
  /** Which world axis maps to the screen vertical (flipped, so up is up). */
  vertical: number
  hMin: number
  hMax: number
  vMin: number
  vMax: number
}

/**
 * The F1 UDP spec does not include track geometry, and the game's world axis
 * conventions are not documented here. Instead of hardcoding an axis, pick the
 * two axes with the largest spread across the selected cars: they form the
 * top-down projection, and the least-spread axis (elevation) is dropped.
 */
function computeProjection(
  samplesByDriver: Map<number, TelemetrySample[]>,
  drivers: Driver[],
): Projection | null {
  const mins = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY]
  const maxs = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY]
  let hasPositions = false

  for (const driver of drivers) {
    for (const sample of samplesByDriver.get(driver.carIndex) ?? []) {
      const position = positionOf(sample)
      if (!position) continue
      hasPositions = true
      for (let axis = 0; axis < 3; axis += 1) {
        if (position[axis] < mins[axis]) mins[axis] = position[axis]
        if (position[axis] > maxs[axis]) maxs[axis] = position[axis]
      }
    }
  }

  if (!hasPositions) return null

  const spreads = [0, 1, 2].sort(
    (a, b) => maxs[b] - mins[b] - (maxs[a] - mins[a]),
  )
  return {
    horizontal: spreads[0],
    vertical: spreads[1],
    hMin: mins[spreads[0]],
    hMax: maxs[spreads[0]],
    vMin: mins[spreads[1]],
    vMax: maxs[spreads[1]],
  }
}

export function TrackMap({ dataset, drivers, timeRange, playback }: TrackMapProps) {
  const [showTrails, setShowTrails] = useState(true)

  const samplesByDriver = useMemo(() => {
    const result = new Map<number, TelemetrySample[]>()
    for (const driver of drivers) {
      result.set(
        driver.carIndex,
        dataset.samples.filter((sample) => sample.carIndex === driver.carIndex),
      )
    }
    return result
  }, [dataset, drivers])

  const projection = useMemo(
    () => computeProjection(samplesByDriver, drivers),
    [samplesByDriver, drivers],
  )

  // Color index per car, matching the driver chips (index in dataset.drivers).
  const colorIndexByCar = useMemo(() => {
    const result = new Map<number, number>()
    dataset.drivers.forEach((driver, index) => result.set(driver.carIndex, index))
    return result
  }, [dataset])

  const colorOf = useCallback(
    (carIndex: number) => {
      const slot = (colorIndexByCar.get(carIndex) ?? 0) % DRIVER_COLOR_SLOTS
      return `var(--series-${slot + 1})`
    },
    [colorIndexByCar],
  )

  const { viewHeight, toScreenX, toScreenY } = useMemo(() => {
    if (!projection) {
      return { viewHeight: 320, toScreenX: () => 0, toScreenY: () => 0 }
    }
    const hSpread = Math.max(projection.hMax - projection.hMin, 1e-6)
    const vSpread = Math.max(projection.vMax - projection.vMin, 1e-6)
    const innerWidth = VIEW_WIDTH - PAD * 2
    // Keep the top-down view close to 1:1, clamped so extreme bounding boxes
    // stay usable.
    const ratio = Math.min(Math.max(vSpread / hSpread, 0.2), 5)
    const innerHeight = innerWidth * ratio
    const hMin = projection.hMin
    const vMax = projection.vMax
    return {
      viewHeight: PAD * 2 + innerHeight,
      toScreenX: (horizontal: number) => PAD + ((horizontal - hMin) / hSpread) * innerWidth,
      toScreenY: (vertical: number) => PAD + ((vMax - vertical) / vSpread) * innerHeight,
    }
  }, [projection])

  // Full-trajectory polylines, one per driver, downsampled for rendering.
  const trails = useMemo(() => {
    if (!projection) return []
    return drivers.map((driver) => {
      const samples = samplesByDriver.get(driver.carIndex) ?? []
      const points: string[] = []
      const stride = Math.max(1, Math.ceil(samples.length / TRAIL_MAX_POINTS))
      for (let index = 0; index < samples.length; index += stride) {
        const position = positionOf(samples[index])
        if (!position) continue
        points.push(
          `${toScreenX(position[projection.horizontal]).toFixed(1)},${toScreenY(
            position[projection.vertical],
          ).toFixed(1)}`,
        )
      }
      const last = samples[samples.length - 1]
      if (last) {
        const position = positionOf(last)
        if (position) {
          points.push(
            `${toScreenX(position[projection.horizontal]).toFixed(1)},${toScreenY(
              position[projection.vertical],
            ).toFixed(1)}`,
          )
        }
      }
      return { carIndex: driver.carIndex, color: colorOf(driver.carIndex), points: points.join(' ') }
    })
  }, [projection, drivers, samplesByDriver, toScreenX, toScreenY, colorOf])

  // Current position of each driver at the playback cursor time.
  const currentPositions = useMemo(() => {
    if (!projection) return []
    return drivers
      .map((driver) => {
        const samples = samplesByDriver.get(driver.carIndex) ?? []
        if (samples.length === 0) return null
        const sample = samples[nearestSampleIndex(samples, playback.time)]
        const position = positionOf(sample)
        if (!position) return null
        return {
          carIndex: driver.carIndex,
          color: colorOf(driver.carIndex),
          x: toScreenX(position[projection.horizontal]),
          y: toScreenY(position[projection.vertical]),
        }
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
  }, [projection, drivers, samplesByDriver, playback.time, toScreenX, toScreenY, colorOf])

  const [rangeStart, rangeEnd] = timeRange
  const duration = Math.max(0, rangeEnd - rangeStart)
  const playbackDisabled = duration <= 0

  return (
    <section className="chart-card trackmap-card" aria-label="Track map">
      <div className="chart-header">
        <div>
          <h2 className="chart-title">Track map</h2>
          <p className="chart-description">
            Car positions from the motion packets, plotted top-down. The track shape
            emerges from the cars&apos; trajectories — positions are world-space
            metres, not track coordinates.
          </p>
        </div>
        <div className="chart-header-actions">
          <label className="trackmap-trails-toggle">
            <input
              type="checkbox"
              checked={showTrails}
              onChange={(event) => setShowTrails(event.target.checked)}
            />
            <span>Trails</span>
          </label>
        </div>
      </div>

      <div className="playback-controls">
        <button
          type="button"
          className="button button-primary playback-toggle"
          onClick={playback.toggle}
          disabled={playbackDisabled}
          aria-pressed={playback.playing}
        >
          {playback.playing ? 'Pause' : 'Play'}
        </button>
        <div className="playback-speeds" role="group" aria-label="Playback speed">
          {PLAYBACK_SPEEDS.map((option) => (
            <button
              type="button"
              key={option}
              className={`playback-speed${playback.speed === option ? ' playback-speed-active' : ''}`}
              aria-pressed={playback.speed === option}
              onClick={() => playback.setSpeed(option)}
              disabled={playbackDisabled}
            >
              {option}×
            </button>
          ))}
        </div>
        <span className="playback-time" aria-live="off">
          {formatTime(Math.max(0, playback.time - rangeStart), 1)} /{' '}
          {formatTime(duration, 1)}
        </span>
        <input
          type="range"
          className="playback-scrubber"
          min={0}
          max={duration || 1}
          step="any"
          value={Math.min(Math.max(playback.time - rangeStart, 0), duration || 1)}
          onChange={(event) => playback.seek(rangeStart + Number(event.target.value))}
          disabled={playbackDisabled}
          aria-label="Playback position"
        />
      </div>

      {projection === null ? (
        <p className="chart-empty">
          No position data in this file — the motion packets are missing.
        </p>
      ) : (
        <div className="trackmap-canvas">
          <svg
            viewBox={`0 0 ${VIEW_WIDTH} ${viewHeight}`}
            role="img"
            aria-label={`Car positions at ${formatTime(Math.max(0, playback.time - rangeStart), 1)}`}
          >
            {showTrails &&
              trails.map((trail) =>
                trail.points ? (
                  <polyline
                    key={trail.carIndex}
                    points={trail.points}
                    fill="none"
                    stroke={trail.color}
                    strokeOpacity={0.3}
                    strokeWidth={1.5}
                    strokeLinejoin="round"
                  />
                ) : null,
              )}
            {currentPositions.map((position) => (
              <circle
                key={position.carIndex}
                cx={position.x}
                cy={position.y}
                r={7}
                fill={position.color}
                stroke="var(--surface)"
                strokeWidth={2}
              />
            ))}
          </svg>
        </div>
      )}

      {drivers.length > 1 && projection !== null && (
        <ul className="chart-legend" aria-label="Track map legend">
          {drivers.map((driver) => (
            <li key={driver.carIndex}>
              <span
                className="driver-chip-dot"
                style={{ background: colorOf(driver.carIndex) }}
                aria-hidden="true"
              />
              {driver.name}
              {driver.raceNumber === null ? '' : ` #${driver.raceNumber}`}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}