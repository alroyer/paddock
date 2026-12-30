import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DriverComparison } from './components/DriverComparison'
import { FileImport } from './components/FileImport'
import { LineChart } from './components/LineChart'
import type { ChartDatum } from './components/LineChart'
import {
  DRIVER_COLOR_SLOTS,
  PEDAL_DOMAIN,
  PEDAL_SERIES,
  SPEED_SERIES,
} from './components/chartConfig'
import { formatBytes, formatNumber, formatTime } from './telemetry/format'
import type { TelemetryDataset, WorkerMessage } from './telemetry/types'
import './App.css'

function driverLabel(carIndex: number, name: string, raceNumber: number | null): string {
  const number = raceNumber === null ? '' : ` · #${raceNumber}`
  return `${name} · car ${carIndex + 1}${number}`
}

const THEME_STORAGE_KEY = 'paddock-theme'

function initialTheme(): 'light' | 'dark' {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (stored === 'light' || stored === 'dark') return stored
  } catch {
    // Storage unavailable (private mode, etc.): fall through to the system theme.
  }
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

function SunIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4" />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
    </svg>
  )
}

function App() {
  const [dataset, setDataset] = useState<TelemetryDataset | null>(null)
  const [selectedCarIndices, setSelectedCarIndices] = useState<number[]>([])
  const [status, setStatus] = useState<'idle' | 'reading' | 'ready' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [progressLines, setProgressLines] = useState(0)
  const [progressBytes, setProgressBytes] = useState(0)
  const [progressTotalBytes, setProgressTotalBytes] = useState(0)
  const [theme, setTheme] = useState<'light' | 'dark'>(initialTheme)
  const [dropActive, setDropActive] = useState(false)
  const workerRef = useRef<Worker | null>(null)
  const dragDepth = useRef(0)
  const busyRef = useRef(false)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // Storage unavailable: the theme still applies for this session.
    }
  }, [theme])

  useEffect(
    () => () => {
      workerRef.current?.terminate()
      workerRef.current = null
    },
    [],
  )

  const handleFile = useCallback((file: File) => {
    if (!file) return
    workerRef.current?.terminate()
    setStatus('reading')
    setError(null)
    setProgress(0)
    setProgressLines(0)
    setProgressBytes(0)
    setProgressTotalBytes(file.size)

    const worker = new Worker(new URL('./telemetry/telemetry.worker.ts', import.meta.url), {
      type: 'module',
    })
    workerRef.current = worker
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      if (workerRef.current !== worker) return
      const message = event.data
      if (message.type === 'progress') {
        setProgressLines(message.linesRead)
        setProgressBytes(message.bytesRead)
        setProgress(
          message.totalBytes > 0
            ? Math.min(100, (message.bytesRead / message.totalBytes) * 100)
            : 0,
        )
      } else if (message.type === 'done') {
        workerRef.current = null
        worker.terminate()
        setDataset(message.dataset)
        const drivers = message.dataset.drivers
        const preferredCar =
          message.dataset.playerCarIndex !== null &&
            drivers.some((driver) => driver.carIndex === message.dataset.playerCarIndex)
            ? message.dataset.playerCarIndex
            : drivers.find((driver) =>
              message.dataset.samples.some(
                (sample) => sample.carIndex === driver.carIndex,
              ),
            )?.carIndex ?? message.dataset.samples[0]?.carIndex ?? null
        setSelectedCarIndices(preferredCar === null ? [] : [preferredCar])
        setStatus('ready')
        setProgress(100)
      } else if (message.type === 'error') {
        workerRef.current = null
        worker.terminate()
        setError(message.message)
        setStatus('error')
      }
    }
    worker.onerror = (event) => {
      if (workerRef.current !== worker) return
      workerRef.current = null
      worker.terminate()
      setError(event.message || 'File processing failed.')
      setStatus('error')
    }
    worker.postMessage({ type: 'parse', file, sourceName: file.name })
  }, [])

  useEffect(() => {
    busyRef.current = status === 'reading'
  }, [status])

  // Accept file drops anywhere in the window, not only in the intro drop zone.
  useEffect(() => {
    const isFileDrag = (event: DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes('Files')

    const onDragEnter = (event: DragEvent) => {
      if (!isFileDrag(event)) return
      event.preventDefault()
      dragDepth.current += 1
      setDropActive(true)
    }
    const onDragOver = (event: DragEvent) => {
      if (!isFileDrag(event)) return
      event.preventDefault()
    }
    const onDragLeave = () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (dragDepth.current === 0) setDropActive(false)
    }
    const onDragEnd = () => {
      dragDepth.current = 0
      setDropActive(false)
    }
    const onDrop = (event: DragEvent) => {
      event.preventDefault()
      dragDepth.current = 0
      setDropActive(false)
      if (busyRef.current) return
      const file = event.dataTransfer?.files?.[0]
      if (file) handleFile(file)
    }

    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('dragend', onDragEnd)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('dragend', onDragEnd)
      window.removeEventListener('drop', onDrop)
    }
  }, [handleFile])

  const selectAllDrivers = () =>
    setSelectedCarIndices(dataset ? dataset.drivers.map((driver) => driver.carIndex) : [])
  const clearDrivers = () => setSelectedCarIndices([])

  const cancelImport = () => {
    workerRef.current?.terminate()
    workerRef.current = null
    setStatus(dataset ? 'ready' : 'idle')
    setError(null)
    setProgress(0)
    setProgressLines(0)
    setProgressBytes(0)
    setProgressTotalBytes(0)
  }

  const toggleDriver = (carIndex: number) => {
    setSelectedCarIndices((current) =>
      current.includes(carIndex)
        ? current.filter((index) => index !== carIndex)
        : [...current, carIndex],
    )
  }

  const selectedDrivers = useMemo(
    () =>
      dataset?.drivers.filter((driver) => selectedCarIndices.includes(driver.carIndex)) ?? [],
    [dataset, selectedCarIndices],
  )
  const singleCarIndex =
    selectedCarIndices.length === 1 ? (selectedCarIndices[0] ?? null) : null
  const selectedDriver =
    singleCarIndex === null
      ? undefined
      : dataset?.drivers.find((driver) => driver.carIndex === singleCarIndex)
  const samples = useMemo(
    () =>
      singleCarIndex === null
        ? []
        : (dataset?.samples.filter((sample) => sample.carIndex === singleCarIndex) ?? []),
    [dataset, singleCarIndex],
  )
  const chartData = useMemo<ChartDatum[]>(
    () =>
      samples.map((sample) => ({
        time: sample.time,
        speed: sample.speed,
        throttle: sample.throttle * 100,
        brake: sample.brake * 100,
        gLongitudinal: sample.gLongitudinal,
        gLateral: sample.gLateral,
      })),
    [samples],
  )
  const latest = samples[samples.length - 1]
  const maximumSpeed = samples.reduce((maximum, sample) => Math.max(maximum, sample.speed), 0)
  const loading = status === 'reading'
  const heading =
    selectedDrivers.length > 1
      ? 'Driver comparison'
      : (selectedDriver?.name ?? 'Telemetry')

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <div>
            <p className="eyebrow">Paddock / telemetry</p>
            <p className="brand-subtitle">Local visualization prototype</p>
          </div>
        </div>
        <div className="header-actions">
          {dataset && (
            <FileImport onFile={handleFile} busy={loading} compact />
          )}
          <button
            type="button"
            className="theme-toggle"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-pressed={theme === 'dark'}
            onClick={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
          </button>
        </div>
      </header>

      <main>
        {!dataset && (
          <section className="intro">
            <p className="eyebrow">From JSONL to charts</p>
            <h1>Explore your drivers’ telemetry.</h1>
            <p className="intro-copy">
              Import a recording to visualize speed, pedals, and G forces without sending
              your data to a server.
            </p>
          </section>
        )}

        {!dataset && <FileImport onFile={handleFile} busy={loading} />}

        {loading && (
          <section
            className={`loading-banner${dataset ? ' loading-banner-overlay' : ''}`}
            aria-live="polite"
          >
            <div className="loading-copy">
              <strong>Analyzing file</strong>
              <span>
                {formatNumber(progressLines)} lines read · {formatBytes(progressBytes)} /{' '}
                {formatBytes(progressTotalBytes)} · {formatNumber(progress, 1)} %
              </span>
            </div>
            <div
              className="progress-track"
              role="progressbar"
              aria-label="Import progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress)}
            >
              <span style={{ width: `${progress}%` }} />
            </div>
            <button
              type="button"
              className="button button-secondary cancel-import"
              onClick={cancelImport}
            >
              Cancel import
            </button>
          </section>
        )}

        {error && (
          <div className="error-banner" role="alert">
            <strong>Unable to display this file.</strong>
            <span>{error}</span>
          </div>
        )}

        {dataset && (
          <section className={`dashboard${loading ? ' dashboard-loading' : ''}`}>
            <div className="dashboard-heading">
              <div>
                <p className="eyebrow">Session / {dataset.sourceName}</p>
                <h1>{heading}</h1>
                <p className="dashboard-subtitle">
                  {selectedDrivers.length > 1
                    ? `${selectedDrivers.length} drivers · shared scales`
                    : selectedDriver
                      ? `Car ${selectedDriver.carIndex + 1}${selectedDriver.raceNumber === null ? '' : ` · #${selectedDriver.raceNumber}`}`
                      : 'Select a driver or compare multiple drivers.'}
                </p>
              </div>
              <div className="file-summary">
                <span>{dataset.sourceName}</span>
                <span>
                  {formatNumber(dataset.linesRead)} packets ·{' '}
                  {formatNumber(dataset.samples.length)} samples
                </span>
              </div>
            </div>

            <div className="filter-bar">
              <div className="driver-filter">
                <div className="driver-filter-heading">
                  <span>Drivers</span>
                  <span className="driver-filter-actions">
                    <span className="driver-filter-count">
                      {formatNumber(selectedCarIndices.length)} selected
                    </span>
                    <button
                      type="button"
                      className="link-button"
                      onClick={selectAllDrivers}
                      disabled={selectedCarIndices.length === dataset.drivers.length}
                    >
                      Select all
                    </button>
                    <button
                      type="button"
                      className="link-button"
                      onClick={clearDrivers}
                      disabled={selectedCarIndices.length === 0}
                    >
                      Clear
                    </button>
                  </span>
                </div>
                <div className="driver-options" role="group" aria-label="Drivers to display">
                  {dataset.drivers.map((driver, index) => {
                    const selected = selectedCarIndices.includes(driver.carIndex)
                    return (
                      <button
                        type="button"
                        key={driver.carIndex}
                        className={`driver-chip${selected ? ' driver-chip-selected' : ''}`}
                        aria-pressed={selected}
                        onClick={() => toggleDriver(driver.carIndex)}
                      >
                        <span
                          className="driver-chip-dot"
                          style={{
                            background: `var(--series-${(index % DRIVER_COLOR_SLOTS) + 1})`,
                          }}
                          aria-hidden="true"
                        />
                        {driverLabel(driver.carIndex, driver.name, driver.raceNumber)}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {selectedCarIndices.length === 0 ? (
              <div className="empty-state">
                <p className="empty-state-title">No driver selected</p>
                <p className="empty-state-copy">
                  Pick one driver above to see speed, pedals and G forces — or select several to
                  compare them on shared scales.
                </p>
              </div>
            ) : selectedCarIndices.length === 1 ? (
              latest ? (
                <>
                  <div className="stats-grid" aria-label="Latest values">
                    <article className="stat-card">
                      <span className="stat-label">Speed</span>
                      <strong>
                        {formatNumber(latest.speed)} <small>km/h</small>
                      </strong>
                      <span className="stat-detail">
                        Maximum: {formatNumber(maximumSpeed)} km/h
                      </span>
                    </article>
                    <article className="stat-card">
                      <span className="stat-label">Pedals</span>
                      <strong>
                        {formatNumber(latest.throttle * 100)} <small>% throttle</small>
                      </strong>
                      <span className="stat-detail">
                        Brake: {formatNumber(latest.brake * 100)} %
                      </span>
                    </article>
                    <article className="stat-card">
                      <span className="stat-label">Longitudinal acceleration</span>
                      <strong>
                        {formatNumber(latest.gLongitudinal, 2)} <small>g</small>
                      </strong>
                      <span className="stat-detail">
                        Lateral: {formatNumber(latest.gLateral, 2)} g
                      </span>
                    </article>
                    <article className="stat-card">
                      <span className="stat-label">Suspension · raw values</span>
                      <strong>
                        {latest.suspensionAcceleration === null
                          ? '—'
                          : formatNumber(latest.suspensionAcceleration, 2)}
                      </strong>
                      <span className="stat-detail">
                        Average of 4 wheels · file units
                      </span>
                    </article>
                  </div>

                  <div className="chart-grid-wide">
                    <LineChart
                      title="Speed"
                      description="Vehicle speed in km/h throughout the session."
                      data={chartData}
                      series={SPEED_SERIES}
                    />
                  </div>
                  <div className="chart-grid-wide">
                    <LineChart
                      title="Pedals"
                      description="Throttle and brake pedal positions, in percent."
                      data={chartData}
                      series={PEDAL_SERIES}
                      yDomain={PEDAL_DOMAIN}
                    />
                  </div>
                </>
              ) : (
                <p className="chart-empty">No data for this driver.</p>
              )
            ) : (
              <DriverComparison dataset={dataset} drivers={selectedDrivers} />
            )}

            <footer className="dashboard-footer">
              <span>
                {formatNumber(dataset.samples.length)} points · duration{' '}
                {formatTime(dataset.durationSeconds, 1)}
              </span>
              <span>
                {dataset.parseErrors > 0
                  ? `${formatNumber(dataset.parseErrors)} important lines could not be parsed and were skipped`
                  : 'File analyzed locally · no data sent'}
              </span>
            </footer>
          </section>
        )}
      </main>

      {dropActive && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-overlay-card">
            <span className="drop-overlay-icon" aria-hidden="true">
              ⌁
            </span>
            <p className="drop-overlay-title">Drop to import</p>
            <p className="drop-overlay-copy">
              Release the JSONL file anywhere to analyze it.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
