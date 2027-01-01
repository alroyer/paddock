import { useCallback, useMemo, useState } from 'react'
import { LineChart } from './LineChart'
import type { ChartDatum, ChartSeries } from './LineChart'
import {
  DRIVER_COLOR_SLOTS,
  ERS_DEPLOY_MODE_SERIES,
  ERS_FLOW_SERIES,
  ERS_STORE_SERIES,
  FIELD_DASH_PATTERNS,
  G_SERIES,
  PEDAL_DOMAIN,
  PEDAL_SERIES,
  SPEED_SERIES,
} from './chartConfig'
import type { Driver, TelemetryDataset, TelemetrySample } from '../telemetry/types'

type Metric = {
  key: string
  label: string
  description: string
  /** One field per drawn line group; multi-field charts draw several lines per driver. */
  fields: { key: string; label: string; series: ChartSeries }[]
  domain?: 'speed' | 'pedals' | 'g'
}

type ComparisonRow = ChartDatum & { frame: number }

const METRICS: Metric[] = [
  {
    key: 'speed',
    label: 'Speed',
    description: 'Speed in km/h.',
    fields: [{ key: 'speed', label: 'Speed', series: SPEED_SERIES[0] }],
    domain: 'speed',
  },
  {
    key: 'throttle',
    label: 'Throttle',
    description: 'Throttle position in percent.',
    fields: [{ key: 'throttle', label: 'Throttle', series: PEDAL_SERIES[0] }],
    domain: 'pedals',
  },
  {
    key: 'brake',
    label: 'Brake',
    description: 'Brake position in percent.',
    fields: [{ key: 'brake', label: 'Brake', series: PEDAL_SERIES[1] }],
    domain: 'pedals',
  },
  {
    key: 'gLongitudinal',
    label: 'Longitudinal G',
    description: 'Longitudinal acceleration in g.',
    fields: [{ key: 'gLongitudinal', label: 'Longitudinal G', series: G_SERIES[0] }],
    domain: 'g',
  },
  {
    key: 'gLateral',
    label: 'Lateral G',
    description: 'Lateral acceleration in g.',
    fields: [{ key: 'gLateral', label: 'Lateral G', series: G_SERIES[1] }],
    domain: 'g',
  },
  {
    key: 'ersStore',
    label: 'ERS battery',
    description: 'ERS energy store in megajoules.',
    fields: [{ key: 'ersStoreEnergy', label: 'ERS store', series: ERS_STORE_SERIES }],
  },
  {
    key: 'ersMode',
    label: 'ERS deploy mode',
    description: 'ERS deployment mode: none, medium, hotlap or boost.',
    fields: [{ key: 'ersDeployMode', label: 'Deploy mode', series: ERS_DEPLOY_MODE_SERIES }],
  },
  {
    key: 'ersFlow',
    label: 'ERS flow',
    description: 'ERS energy harvested and deployed this lap, in megajoules.',
    fields: ERS_FLOW_SERIES.map((series) => ({
      key: series.key,
      label: series.label,
      series,
    })),
  },
]

const DRIVER_DASH_PATTERNS: (string | undefined)[] = [undefined, '6 4', '2 3']

// Column key holding one driver's value for one metric field in a comparison row.
function metricRowKey(carIndex: number, fieldKey: string): string {
  return `car${carIndex}_${fieldKey}`
}

// ERS energy arrives in joules; the charts display megajoules.
function joulesToMegajoules(value: number | null): number | null {
  return value === null ? null : value / 1_000_000
}

function toChartDatum(sample: TelemetrySample): ChartDatum {
  return {
    time: sample.time,
    speed: sample.speed,
    throttle: sample.throttle * 100,
    brake: sample.brake * 100,
    gLongitudinal: sample.gLongitudinal,
    gLateral: sample.gLateral,
    ersStoreEnergy: joulesToMegajoules(sample.ersStoreEnergy),
    ersDeployMode: sample.ersDeployMode,
    ersHarvestedThisLapMguk: joulesToMegajoules(sample.ersHarvestedThisLapMguk),
    ersHarvestedThisLapMguh: joulesToMegajoules(sample.ersHarvestedThisLapMguh),
    ersHarvestLimitPerLap: joulesToMegajoules(sample.ersHarvestLimitPerLap),
    ersDeployedThisLap: joulesToMegajoules(sample.ersDeployedThisLap),
  }
}

type DriverComparisonProps = {
  dataset: TelemetryDataset
  drivers: Driver[]
  /** Absolute session time of the playback cursor, drawn on every chart. */
  cursorTime?: number | null
  /** Called with a clicked chart's time to seek the shared playback cursor. */
  onSeek?: (time: number) => void
}

export function DriverComparison({ dataset, drivers, cursorTime, onSeek }: DriverComparisonProps) {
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

  const domains = useMemo(() => {
    let firstTime = Number.POSITIVE_INFINITY
    let lastTime = Number.NEGATIVE_INFINITY
    let maximumSpeed = 0
    let maximumAbsoluteG = 1

    for (const driver of drivers) {
      for (const sample of samplesByDriver.get(driver.carIndex) ?? []) {
        firstTime = Math.min(firstTime, sample.time)
        lastTime = Math.max(lastTime, sample.time)
        maximumSpeed = Math.max(maximumSpeed, sample.speed)
        maximumAbsoluteG = Math.max(
          maximumAbsoluteG,
          Math.abs(sample.gLongitudinal),
          Math.abs(sample.gLateral),
        )
      }
    }

    if (!Number.isFinite(firstTime) || !Number.isFinite(lastTime)) {
      firstTime = 0
      lastTime = 1
    }
    if (lastTime <= firstTime) lastTime = firstTime + 1

    const speedMaximum = Math.max(100, Math.ceil((maximumSpeed * 1.12) / 50) * 50)
    const gLimit = Math.ceil(maximumAbsoluteG * 1.15 * 10) / 10

    return {
      timeDomain: [firstTime, lastTime] as [number, number],
      speedDomain: [0, speedMaximum] as [number, number],
      gDomain: [-gLimit, gLimit] as [number, number],
    }
  }, [drivers, samplesByDriver])

  const driverIndexes = useMemo(
    () =>
      new Map(
        dataset.drivers.map((driver, index) => [driver.carIndex, index] as const),
      ),
    [dataset.drivers],
  )

  // One row per frame/time, holding every metric for every selected driver.
  // Each chart below reads only its own columns from this shared array.
  const comparisonData = useMemo<ChartDatum[]>(() => {
    const rows = new Map<string, ComparisonRow>()

    for (const driver of drivers) {
      for (const sample of samplesByDriver.get(driver.carIndex) ?? []) {
        // Cars in the same frame have the same session timestamp. Keep one row
        // per frame/time and leave other drivers' values empty when absent.
        const rowKey = `${sample.frame}:${sample.time}`
        const row = rows.get(rowKey) ?? { time: sample.time, frame: sample.frame }
        const datum = toChartDatum(sample)
        for (const metric of METRICS) {
          for (const field of metric.fields) {
            row[metricRowKey(driver.carIndex, field.key)] = datum[field.key]
          }
        }
        rows.set(rowKey, row)
      }
    }

    return [...rows.values()].sort((a, b) => a.time - b.time || a.frame - b.frame)
  }, [drivers, samplesByDriver])

  // One series per driver per field of each metric: color identifies the
  // driver (as in every other chart), the dash pattern tells the fields of a
  // multi-field chart (ERS flow) apart.
  const comparisonSeriesByMetric = useMemo(
    () =>
      new Map(
        METRICS.map((metric) => [
          metric.key,
          drivers.flatMap<ChartSeries>((driver) => {
            const driverIndex = driverIndexes.get(driver.carIndex) ?? 0
            const colorSlot = driverIndex % DRIVER_COLOR_SLOTS
            const styleSlot = Math.floor(driverIndex / DRIVER_COLOR_SLOTS)
            const driverLabel = `${driver.name} #${driver.raceNumber === null ? '' : driver.raceNumber}`
            return metric.fields.map((field, fieldIndex) => ({
              ...field.series,
              key: metricRowKey(driver.carIndex, field.key),
              label:
                metric.fields.length > 1
                  ? `${driverLabel} · ${field.label}`
                  : driverLabel,
              color: `var(--series-${colorSlot + 1})`,
              dash:
                metric.fields.length > 1
                  ? FIELD_DASH_PATTERNS[fieldIndex % FIELD_DASH_PATTERNS.length]
                  : DRIVER_DASH_PATTERNS[styleSlot],
            }))
          }),
        ]),
      ),
    [driverIndexes, drivers],
  )

  const isComparison = drivers.length > 1

  // One zoom window shared by every metric chart: zooming any chart applies the
  // same time range to all of them. Tagged with the time domain it was picked
  // from, so a new dataset (file import, driver selection change) invalidates
  // it during render — no effect needed.
  const [zoom, setZoom] = useState<{
    domain: [number, number]
    range: [number, number]
  } | null>(null)
  const sharedViewRange =
    zoom !== null && zoom.domain === domains.timeDomain ? zoom.range : null

  const handleViewRangeChange = useCallback(
    (range: [number, number] | null) => {
      setZoom(range === null ? null : { domain: domains.timeDomain, range })
    },
    [domains.timeDomain],
  )

  return (
    <section
      className="comparison-view"
      aria-label={isComparison ? 'Driver comparison' : 'Driver metrics'}
    >
      <div className="comparison-toolbar">
        <p className="eyebrow">{isComparison ? 'Comparison' : 'Metrics'}</p>
        <p className="comparison-note">
          All metrics are displayed. Each driver has its own line with shared time and
          value scales. Drag on any chart to zoom all of them to the same time range.
        </p>
      </div>

      <div className="comparison-charts">
        {METRICS.map((metric) => (
          <LineChart
            key={metric.key}
            title={isComparison ? `${metric.label} comparison` : metric.label}
            description={`${metric.description} ${
              metric.fields.length > 1
                ? 'One line per driver per field.'
                : 'One line per selected driver.'
            }`}
            data={comparisonData}
            series={comparisonSeriesByMetric.get(metric.key) ?? []}
            yDomain={
              metric.domain === 'speed'
                ? domains.speedDomain
                : metric.domain === 'pedals'
                  ? PEDAL_DOMAIN
                  : metric.domain === 'g'
                    ? domains.gDomain
                    : undefined
            }
            xDomain={domains.timeDomain}
            cursorTime={cursorTime}
            onSeek={onSeek}
            viewRange={sharedViewRange}
            onViewRangeChange={handleViewRangeChange}
          />
        ))}
      </div>
    </section>
  )
}
