import type { ChartSeries } from './LineChart'
import { formatNumber } from '../telemetry/format'

export const SPEED_SERIES: ChartSeries[] = [
  {
    key: 'speed',
    label: 'Speed',
    color: 'var(--series-1)',
    unit: 'km/h',
    format: (value) => `${formatNumber(value)} km/h`,
  },
]

export const PEDAL_SERIES: ChartSeries[] = [
  {
    key: 'throttle',
    label: 'Throttle',
    color: 'var(--series-1)',
    unit: '%',
    format: (value) => `${formatNumber(value)} %`,
  },
  {
    key: 'brake',
    label: 'Brake',
    color: 'var(--series-2)',
    unit: '%',
    dash: '6 4',
    format: (value) => `${formatNumber(value)} %`,
  },
]

export const G_SERIES: ChartSeries[] = [
  {
    key: 'gLongitudinal',
    label: 'Longitudinal G',
    color: 'var(--series-1)',
    unit: 'g',
    format: (value) => `${formatNumber(value, 2)} g`,
  },
  {
    key: 'gLateral',
    label: 'Lateral G',
    color: 'var(--series-2)',
    unit: 'g',
    dash: '6 4',
    format: (value) => `${formatNumber(value, 2)} g`,
  },
]

export const PEDAL_DOMAIN: [number, number] = [0, 100]

// ERS energy arrives in joules; DriverComparison converts it to megajoules
// before charting, so these formatters take megajoules.
const megajoulesFormat = (value: number): string =>
  `${formatNumber(value, 2)} MJ`

export const ERS_STORE_SERIES: ChartSeries = {
  key: 'ersStoreEnergy',
  label: 'ERS store',
  color: 'var(--series-1)',
  unit: 'MJ',
  format: megajoulesFormat,
}

// Game docs: 0 = none, 1 = medium, 2 = hotlap, 3 = boost.
export const ERS_DEPLOY_MODE_NAMES = ['none', 'medium', 'hotlap', 'boost'] as const

export const ERS_DEPLOY_MODE_SERIES: ChartSeries = {
  key: 'ersDeployMode',
  label: 'Deploy mode',
  color: 'var(--series-1)',
  unit: '',
  format: (value) => ERS_DEPLOY_MODE_NAMES[value] ?? formatNumber(value, 0),
}

export const ERS_FLOW_SERIES: ChartSeries[] = [
  {
    key: 'ersHarvestedThisLapMguk',
    label: 'Harvested MGU-K',
    color: 'var(--series-1)',
    unit: 'MJ',
    format: megajoulesFormat,
  },
  {
    key: 'ersHarvestedThisLapMguh',
    label: 'Harvested MGU-H',
    color: 'var(--series-2)',
    unit: 'MJ',
    format: megajoulesFormat,
  },
  {
    key: 'ersDeployedThisLap',
    label: 'Deployed this lap',
    color: 'var(--series-3)',
    unit: 'MJ',
    format: megajoulesFormat,
  },
  {
    key: 'ersHarvestLimitPerLap',
    label: 'Harvest limit per lap',
    color: 'var(--series-4)',
    unit: 'MJ',
    format: megajoulesFormat,
  },
]

// Dash patterns telling the fields of a multi-field chart apart (the ERS flow
// chart carries four per driver). Driver identity stays encoded by color.
export const FIELD_DASH_PATTERNS: (string | undefined)[] = [
  undefined,
  '6 4',
  '2 3',
  '1 3',
]

// The parser supports at most 24 cars. After the first eight colors, use a
// different dash pattern instead of generating or cycling through new hues.
export const DRIVER_COLOR_SLOTS = 8
