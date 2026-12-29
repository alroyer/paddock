import { useEffect, useMemo, useRef, useState } from 'react'
import { DriverComparison } from './components/DriverComparison'
import { FileImport } from './components/FileImport'
import { LineChart } from './components/LineChart'
import type { ChartDatum } from './components/LineChart'
import {
  G_SERIES,
  PEDAL_DOMAIN,
  PEDAL_SERIES,
  SPEED_SERIES,
} from './components/chartConfig'
import { formatNumber, formatTime } from './telemetry/format'
import type { TelemetryDataset, WorkerMessage } from './telemetry/types'
import './App.css'

function driverLabel(carIndex: number, name: string, raceNumber: number | null): string {
  const number = raceNumber === null ? '' : ` · #${raceNumber}`
  return `${name} · voiture ${carIndex + 1}${number}`
}

function App() {
  const [dataset, setDataset] = useState<TelemetryDataset | null>(null)
  const [selectedCarIndices, setSelectedCarIndices] = useState<number[]>([])
  const [status, setStatus] = useState<'idle' | 'reading' | 'ready' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [progressLines, setProgressLines] = useState(0)
  const [theme, setTheme] = useState<'light' | 'dark'>('dark')
  const workerRef = useRef<Worker | null>(null)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(
    () => () => {
      workerRef.current?.terminate()
    },
    [],
  )

  const handleFile = (file: File) => {
    if (!file) return
    workerRef.current?.terminate()
    setStatus('reading')
    setError(null)
    setProgress(0)
    setProgressLines(0)

    const worker = new Worker(new URL('./telemetry/telemetry.worker.ts', import.meta.url), {
      type: 'module',
    })
    workerRef.current = worker
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      if (workerRef.current !== worker) return
      const message = event.data
      if (message.type === 'progress') {
        setProgressLines(message.linesRead)
        setProgress(
          message.totalBytes > 0
            ? Math.min(100, (message.bytesRead / message.totalBytes) * 100)
            : 0,
        )
      } else if (message.type === 'done') {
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
        setError(message.message)
        setStatus('error')
      }
    }
    worker.onerror = (event) => {
      if (workerRef.current !== worker) return
      setError(event.message || 'Le traitement du fichier a échoué.')
      setStatus('error')
    }
    worker.postMessage({ type: 'parse', file, sourceName: file.name })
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
      ? 'Comparaison de pilotes'
      : (selectedDriver?.name ?? 'Télémétrie')

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <div>
            <p className="eyebrow">Paddock / télémétrie</p>
            <p className="brand-subtitle">Prototype de visualisation locale</p>
          </div>
        </div>
        <div className="header-actions">
          {dataset && (
            <FileImport onFile={handleFile} busy={loading} compact />
          )}
          <button
            type="button"
            className="theme-toggle"
            aria-label={theme === 'dark' ? 'Activer le thème clair' : 'Activer le thème sombre'}
            aria-pressed={theme === 'dark'}
            onClick={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? 'Thème clair' : 'Thème sombre'}
          </button>
        </div>
      </header>

      <main>
        {!dataset && (
          <section className="intro">
            <p className="eyebrow">Du JSONL au graphique</p>
            <h1>Explorez la télémétrie de vos pilotes.</h1>
            <p className="intro-copy">
              Importez un enregistrement pour visualiser la vitesse, les pédales et les
              efforts G, sans envoyer vos données à un serveur.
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
              <strong>Analyse du fichier en cours</strong>
              <span>
                {formatNumber(progressLines)} lignes lues · {formatNumber(progress, 1)} %
              </span>
            </div>
            <div
              className="progress-track"
              role="progressbar"
              aria-label="Progression de l’analyse"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress)}
            >
              <span style={{ width: `${progress}%` }} />
            </div>
          </section>
        )}

        {error && (
          <div className="error-banner" role="alert">
            <strong>Impossible d’afficher ce fichier.</strong>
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
                    ? `${selectedDrivers.length} pilotes · échelles partagées`
                    : selectedDriver
                      ? `Voiture ${selectedDriver.carIndex + 1}${selectedDriver.raceNumber === null ? '' : ` · n° ${selectedDriver.raceNumber}`}`
                      : 'Sélectionnez un pilote'}
                </p>
              </div>
              <div className="file-summary">
                <span>{dataset.sourceName}</span>
                <span>
                  {formatNumber(dataset.linesRead)} paquets ·{' '}
                  {formatNumber(dataset.samples.length)} échantillons
                </span>
              </div>
            </div>

            <div className="filter-bar">
              <div className="driver-filter">
                <div className="driver-filter-heading">
                  <span>Pilotes</span>
                  <span>
                    {selectedCarIndices.length} sélectionné
                    {selectedCarIndices.length > 1 ? 's' : ''}
                  </span>
                </div>
                <div className="driver-options">
                  {dataset.drivers.map((driver) => (
                    <label className="driver-option" key={driver.carIndex}>
                      <input
                        type="checkbox"
                        checked={selectedCarIndices.includes(driver.carIndex)}
                        onChange={() => toggleDriver(driver.carIndex)}
                      />
                      <span>
                        {driverLabel(driver.carIndex, driver.name, driver.raceNumber)}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              <p className="filter-note">
                Sélectionnez plusieurs pilotes pour comparer. Les graphiques de comparaison
                utilisent des échelles partagées.
              </p>
            </div>

            {selectedCarIndices.length === 0 ? (
              <p className="chart-empty">Sélectionnez au moins un pilote.</p>
            ) : selectedCarIndices.length === 1 ? (
              latest ? (
                <>
                  <div className="stats-grid" aria-label="Dernières valeurs">
                    <article className="stat-card">
                      <span className="stat-label">Vitesse</span>
                      <strong>
                        {formatNumber(latest.speed)} <small>km/h</small>
                      </strong>
                      <span className="stat-detail">
                        Maximum : {formatNumber(maximumSpeed)} km/h
                      </span>
                    </article>
                    <article className="stat-card">
                      <span className="stat-label">Pédales</span>
                      <strong>
                        {formatNumber(latest.throttle * 100)} <small>% accél.</small>
                      </strong>
                      <span className="stat-detail">
                        Frein : {formatNumber(latest.brake * 100)} %
                      </span>
                    </article>
                    <article className="stat-card">
                      <span className="stat-label">Accélération longitudinale</span>
                      <strong>
                        {formatNumber(latest.gLongitudinal, 2)} <small>g</small>
                      </strong>
                      <span className="stat-detail">
                        Latéral : {formatNumber(latest.gLateral, 2)} g
                      </span>
                    </article>
                    <article className="stat-card">
                      <span className="stat-label">Suspension · valeurs brutes</span>
                      <strong>
                        {latest.suspensionAcceleration === null
                          ? '—'
                          : formatNumber(latest.suspensionAcceleration, 2)}
                      </strong>
                      <span className="stat-detail">
                        Moyenne des 4 roues · unités du fichier
                      </span>
                    </article>
                  </div>

                  <div className="chart-grid">
                    <LineChart
                      title="Vitesse"
                      description="Vitesse du véhicule en km/h au fil de la session."
                      data={chartData}
                      series={SPEED_SERIES}
                    />
                    <LineChart
                      title="Pédales"
                      description="Position des pédales accélérateur et frein, en pourcentage."
                      data={chartData}
                      series={PEDAL_SERIES}
                      yDomain={PEDAL_DOMAIN}
                    />
                    <div className="chart-card-wide">
                      <LineChart
                        title="Efforts G"
                        description="Accélérations longitudinales et latérales, en g. Le zéro est matérialisé."
                        data={chartData}
                        series={G_SERIES}
                      />
                    </div>
                  </div>
                </>
              ) : (
                <p className="chart-empty">Aucune donnée pour ce pilote.</p>
              )
            ) : (
              <DriverComparison dataset={dataset} drivers={selectedDrivers} />
            )}

            <footer className="dashboard-footer">
              <span>
                {formatNumber(dataset.samples.length)} points · durée{' '}
                {formatTime(dataset.durationSeconds, 1)}
              </span>
              <span>
                {dataset.parseErrors > 0
                  ? `${formatNumber(dataset.parseErrors)} lignes importantes illisibles ignorées`
                  : 'Fichier analysé localement · aucune donnée envoyée'}
              </span>
            </footer>
          </section>
        )}
      </main>
    </div>
  )
}

export default App
