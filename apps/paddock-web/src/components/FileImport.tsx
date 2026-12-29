import { useId, useState } from 'react'
import type { DragEvent } from 'react'

type FileImportProps = {
  onFile: (file: File) => void
  busy?: boolean
  compact?: boolean
}

export function FileImport({ onFile, busy = false, compact = false }: FileImportProps) {
  const inputId = useId()
  const [dragging, setDragging] = useState(false)

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files[0]
    if (file && !busy) onFile(file)
  }

  if (compact) {
    return (
      <div className="file-picker file-picker-compact">
        <input
          id={inputId}
          className="file-input"
          type="file"
          accept=".jsonl,.json,.txt,application/x-ndjson,text/plain"
          disabled={busy}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            if (file) onFile(file)
            event.currentTarget.value = ''
          }}
        />
        <label htmlFor={inputId} className="button button-secondary">
          {busy ? 'Analyse en cours…' : 'Nouveau fichier'}
        </label>
      </div>
    )
  }

  return (
    <div
      className={`drop-zone${dragging ? ' drop-zone-active' : ''}`}
      onDragEnter={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDragging(false)
        }
      }}
      onDrop={handleDrop}
    >
      <div className="drop-zone-icon" aria-hidden="true">
        ⌁
      </div>
      <p className="drop-zone-title">Glissez votre fichier JSONL ici</p>
      <p className="drop-zone-copy">
        Une ligne par paquet · analyse locale dans votre navigateur
      </p>
      <div className="file-picker">
        <input
          id={inputId}
          className="file-input"
          type="file"
          accept=".jsonl,.json,.txt,application/x-ndjson,text/plain"
          disabled={busy}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            if (file) onFile(file)
            event.currentTarget.value = ''
          }}
        />
        <label htmlFor={inputId} className="button button-primary">
          {busy ? 'Analyse en cours…' : 'Sélectionner un fichier'}
        </label>
      </div>
      <p className="drop-zone-hint">
        Le fichier peut faire plusieurs centaines de Mo : le traitement est effectué
        en arrière-plan.
      </p>
    </div>
  )
}
