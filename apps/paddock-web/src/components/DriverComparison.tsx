import { useMemo, useState } from 'react'
import { LineChart } from './LineChart'
import type { ChartSeries } from './LineChart'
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

const METRICS: Metric[] = [
  {
    key: 'speed',
    label: 'Vitesse',
    description: 'Vitesse en km/h.',
    series: SPEED_SERIES[0],
    domain: 'speed',
  },
  {
    key: 'throttle',
    label: 'Accélérateur',
    description: 'Position de l’accélérateur en pourcentage.',
    series: PEDAL_SERIES[0],
    domain: 'pedals',
  },
  {
    key: 'brake',
    label: 'Frein',
    description: 'Position du frein en pourcentage.',
    series: PEDAL_SERIES[1],
    domain: 'pedals',
  },
  {
    key: 'gLongitudinal',
    label: 'G longitudinal',
    description: 'Accélération longitudinale en g.',
    series: G_SERIES[0],
    domain: 'g',
  },
  {
    key: 'gLateral',
    label: 'G latéral',
    description: 'Accélération latérale en g.',
    series: G_SERIES[1],
    domain: 'g',
  },
]

function toChartData(samples: TelemetrySample[]) {
  return samples.map((sample) => ({
    time: sample.time,
    speed: sample.speed,
    throttle: sample.throttle * 100,
    brake: sample.brake * 100,
    gLongitudinal: sample.gLongitudinal,
    gLateral: sample.gLateral,
  }))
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

  const chartDataByDriver = useMemo(() => {
    const result = new Map<number, ReturnType<typeof toChartData>>()
    for (const driver of drivers) {
      result.set(driver.carIndex, toChartData(samplesByDriver.get(driver.carIndex) ?? []))
    }
    return result
  }, [drivers, samplesByDriver])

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
  const activeSeries = useMemo(() => [activeMetric.series], [activeMetric.series])
  const yDomain =
    activeMetric.domain === 'speed'
      ? domains.speedDomain
      : activeMetric.domain === 'pedals'
        ? PEDAL_DOMAIN
        : domains.gDomain

  return (
    <section className="comparison-view" aria-label="Comparaison des pilotes">
      <div className="comparison-toolbar">
        <p className="eyebrow">Comparaison</p>
        <p className="comparison-note">
          Choisissez une métrique. Les échelles de temps et de valeurs sont partagées entre
          les pilotes sélectionnés.
        </p>
      </div>

      <div className="metric-selector" role="group" aria-label="Métrique à comparer">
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

      <h3 className="comparison-subheading">Dernières valeurs</h3>
      <div className="comparison-summary table-scroll">
        <table>
          <caption className="sr-only">Dernières valeurs des pilotes sélectionnés</caption>
          <thead>
            <tr>
              <th scope="col">Pilote</th>
              <th scope="col">Vitesse (km/h)</th>
              <th scope="col">Accélérateur (%)</th>
              <th scope="col">Frein (%)</th>
              <th scope="col">G longitudinal</th>
              <th scope="col">G latéral</th>
            </tr>
          </thead>
          <tbody>
            {drivers.map((driver) => {
              const samples = samplesByDriver.get(driver.carIndex) ?? []
              const latest = samples[samples.length - 1]
              return (
                <tr key={driver.carIndex}>
                  <th scope="row">
                    {driver.name} · voiture {driver.carIndex + 1}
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
        {drivers.map((driver) => (
          <LineChart
            key={driver.carIndex}
            title={`${driver.name} · ${activeMetric.label}`}
            description={`Voiture ${driver.carIndex + 1}. ${activeMetric.description}`}
            data={chartDataByDriver.get(driver.carIndex) ?? []}
            series={activeSeries}
            yDomain={yDomain}
            xDomain={domains.timeDomain}
          />
        ))}
      </div>
    </section>
  )
}
