export interface Driver {
  carIndex: number
  name: string
  raceNumber: number | null
  teamId: number | null
  aiControlled: boolean
}

export interface TelemetrySample {
  frame: number
  time: number
  carIndex: number
  speed: number
  throttle: number
  brake: number
  steer: number
  gear: number
  rpm: number
  drs: number
  gLongitudinal: number
  gLateral: number
  gVertical: number
  suspensionAcceleration: number | null
  brakeTemperature: number | null
  tyreTemperature: number | null
}

export interface TelemetryDataset {
  drivers: Driver[]
  samples: TelemetrySample[]
  playerCarIndex: number | null
  sourceName: string
  linesRead: number
  relevantPackets: number
  parseErrors: number
  durationSeconds: number
}

export type WorkerMessage =
  | {
      type: 'progress'
      linesRead: number
      relevantPackets: number
      bytesRead: number
      totalBytes: number
    }
  | { type: 'done'; dataset: TelemetryDataset }
  | { type: 'error'; message: string }
