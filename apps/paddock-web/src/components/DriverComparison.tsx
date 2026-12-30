import { useMemo } from 'react'
import { LineChart } from './LineChart'
import type { ChartDatum, ChartSeries } from './LineChart'
import {
  DRIVER_COLOR_SLOTS,
  G_SERIES,
  PEDAL_DOMAIN,
  PEDAL_SERIES,
  SPEED_SERIES,
} from './chartConfig'
import type { Driver, TelemetryDataset, TelemetrySample } from '../telemetry/types'

type MetricKey = 'speed' | 'throttle' | 'brake' | 'gLongitudinal' | 'gLateral'
type Metric = {
  key: MetricKey
  label: string
  description: string
  series: ChartSeries
  domain: 'speed' | 'pedals' | 'g'
}

type ComparisonRow = ChartDatum & { frame: number }

const METRICS: Metric[] = [
  {
    key: 'speed',
    label: 'Speed',
    description: 'Speed in km/h.',
    series: SPEED_SERIES[0],
    domain: 'speed',
  },
  {
    key: 'throttle',
    label: 'Throttle',
    description: 'Throttle position in percent.',
    series: PEDAL_SERIES[0],
    domain: 'pedals',
  },
  {
    key: 'brake',
    label: 'Brake',
    description: 'Brake position in percent.',
    series: PEDAL_SERIES[1],
    domain: 'pedals',
  },
  {
    key: 'gLongitudinal',
    label: 'Longitudinal G',
    description: 'Longitudinal acceleration in g.',
    series: G_SERIES[0],
    domain: 'g',
  },
  {
    key: 'gLateral',
    label: 'Lateral G',
    description: 'Lateral acceleration in g.',
    series: G_SERIES[1],
    domain: 'g',
  },
]

const DRIVER_DASH_PATTERNS: (string | undefined)[] = [undefined, '6 4', '2 3']

// Column key holding one driver's value for one metric in a comparison row.
function metricRowKey(carIndex: number, metricKey: MetricKey): string {
  return `car${carIndex}_${metricKey}`
}

function toChartDatum(sample: TelemetrySample): ChartDatum {
  return {
    time: sample.time,
    speed: sample.speed,
    throttle: sample.throttle * 100,
    brake: sample.brake * 100,
    gLongitudinal: sample.gLongitudinal,
    gLateral: sample.gLateral,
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
          row[metricRowKey(driver.carIndex, metric.key)] = datum[metric.key]
        }
        rows.set(rowKey, row)
      }
    }

    return [...rows.values()].sort((a, b) => a.time - b.time || a.frame - b.frame)
  }, [drivers, samplesByDriver])

  const comparisonSeriesByMetric = useMemo(
    () =>
      new Map(
        METRICS.map((metric) => [
          metric.key,
          drivers.map<ChartSeries>((driver) => {
            const driverIndex = driverIndexes.get(driver.carIndex) ?? 0
            const colorSlot = driverIndex % DRIVER_COLOR_SLOTS
            const styleSlot = Math.floor(driverIndex / DRIVER_COLOR_SLOTS)
            return {
              ...metric.series,
              key: metricRowKey(driver.carIndex, metric.key),
              label: `${driver.name} #${driver.raceNumber === null ? '' : driver.raceNumber}`,
              color: `var(--series-${colorSlot + 1})`,
              dash: DRIVER_DASH_PATTERNS[styleSlot],
            }
          }),
        ]),
      ),
    [driverIndexes, drivers],
  )

  const isComparison = drivers.length > 1

  return (
    <section
      className="comparison-view"
      aria-label={isComparison ? 'Driver comparison' : 'Driver metrics'}
    >
      <div className="comparison-toolbar">
        <p className="eyebrow">{isComparison ? 'Comparison' : 'Metrics'}</p>
        <p className="comparison-note">
          All metrics are displayed. Each driver has its own line with shared time and
          value scales.
        </p>
      </div>

      <div className="comparison-charts">
        {METRICS.map((metric) => (
          <LineChart
            key={metric.key}
            title={isComparison ? `${metric.label} comparison` : metric.label}
            description={`${metric.description} One line per selected driver.`}
            data={comparisonData}
            series={comparisonSeriesByMetric.get(metric.key) ?? []}
            yDomain={
              metric.domain === 'speed'
                ? domains.speedDomain
                : metric.domain === 'pedals'
                  ? PEDAL_DOMAIN
                  : domains.gDomain
            }
            xDomain={domains.timeDomain}
            cursorTime={cursorTime}
            onSeek={onSeek}
          />
        ))}
      </div>
    </section>
  )
}
