import { useMemo, useState } from 'react'
import { LineChart } from './LineChart'
import type { ChartDatum, ChartSeries } from './LineChart'
import {
  G_SERIES,
  PEDAL_DOMAIN,
  PEDAL_SERIES,
  SPEED_SERIES,
} from './chartConfig'
import { formatNumber } from '../telemetry/format'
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

const DRIVER_COLOR_SLOTS = 8
// The parser supports at most 24 cars. After the first eight colors, use a
// different dash pattern instead of generating or cycling through new hues.
const DRIVER_DASH_PATTERNS: (string | undefined)[] = [undefined, '6 4', '2 3']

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
}

export function DriverComparison({ dataset, drivers }: DriverComparisonProps) {
  const [metricKey, setMetricKey] = useState<MetricKey>('speed')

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

  const activeMetric = METRICS.find((metric) => metric.key === metricKey) ?? METRICS[0]
  const driverIndexes = useMemo(
    () =>
      new Map(
        dataset.drivers.map((driver, index) => [driver.carIndex, index] as const),
      ),
    [dataset.drivers],
  )

  const comparisonData = useMemo<ChartDatum[]>(() => {
    const rows = new Map<string, ComparisonRow>()

    for (const driver of drivers) {
      for (const sample of samplesByDriver.get(driver.carIndex) ?? []) {
        // Cars in the same frame have the same session timestamp. Keep one row
        // per frame/time and leave other drivers' values empty when absent.
        const rowKey = `${sample.frame}:${sample.time}`
        const row = rows.get(rowKey) ?? { time: sample.time, frame: sample.frame }
        row[`car${driver.carIndex}`] = toChartDatum(sample)[activeMetric.key]
        rows.set(rowKey, row)
      }
    }

    return [...rows.values()].sort((a, b) => a.time - b.time || a.frame - b.frame)
  }, [activeMetric.key, drivers, samplesByDriver])

  const comparisonSeries = useMemo<ChartSeries[]>(
    () =>
      drivers.map((driver) => {
        const driverIndex = driverIndexes.get(driver.carIndex) ?? 0
        const colorSlot = driverIndex % DRIVER_COLOR_SLOTS
        const styleSlot = Math.floor(driverIndex / DRIVER_COLOR_SLOTS)
        return {
          ...activeMetric.series,
          key: `car${driver.carIndex}`,
          label: `${driver.name} · car ${driver.carIndex + 1}`,
          color: `var(--series-${colorSlot + 1})`,
          dash: DRIVER_DASH_PATTERNS[styleSlot],
        }
      }),
    [activeMetric.series, driverIndexes, drivers],
  )

  const yDomain =
    activeMetric.domain === 'speed'
      ? domains.speedDomain
      : activeMetric.domain === 'pedals'
        ? PEDAL_DOMAIN
        : domains.gDomain

  return (
    <section className="comparison-view" aria-label="Driver comparison">
      <div className="comparison-toolbar">
        <p className="eyebrow">Comparison</p>
        <p className="comparison-note">
          Choose a metric. Each driver has its own line with shared time and value scales.
        </p>
      </div>

      <div className="metric-selector" role="group" aria-label="Metric to compare">
        {METRICS.map((metric) => (
          <button
            type="button"
            key={metric.key}
            aria-pressed={metric.key === metricKey}
            className={metric.key === metricKey ? 'metric-button-active' : undefined}
            onClick={() => setMetricKey(metric.key)}
          >
            {metric.label}
          </button>
        ))}
      </div>

      <h3 className="comparison-subheading">Latest values</h3>
      <div className="comparison-summary table-scroll">
        <table>
          <caption className="sr-only">Latest values for selected drivers</caption>
          <thead>
            <tr>
              <th scope="col">Driver</th>
              <th scope="col">Speed (km/h)</th>
              <th scope="col">Throttle (%)</th>
              <th scope="col">Brake (%)</th>
              <th scope="col">Longitudinal G</th>
              <th scope="col">Lateral G</th>
            </tr>
          </thead>
          <tbody>
            {drivers.map((driver) => {
              const samples = samplesByDriver.get(driver.carIndex) ?? []
              const latest = samples[samples.length - 1]
              return (
                <tr key={driver.carIndex}>
                  <th scope="row">
                    {driver.name} · car {driver.carIndex + 1}
                  </th>
                  <td>{latest ? formatNumber(latest.speed) : '—'}</td>
                  <td>{latest ? formatNumber(latest.throttle * 100, 1) : '—'}</td>
                  <td>{latest ? formatNumber(latest.brake * 100, 1) : '—'}</td>
                  <td>{latest ? formatNumber(latest.gLongitudinal, 2) : '—'}</td>
                  <td>{latest ? formatNumber(latest.gLateral, 2) : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="comparison-charts">
        <LineChart
          title={`${activeMetric.label} comparison`}
          description={`${activeMetric.description} One line per selected driver.`}
          data={comparisonData}
          series={comparisonSeries}
          yDomain={yDomain}
          xDomain={domains.timeDomain}
        />
      </div>
    </section>
  )
}
