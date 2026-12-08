import { useCallback, useEffect, useRef, useState } from 'react'
import { EffectPanel } from './components/EffectPanel'
import { PhotoPicker } from './components/PhotoPicker'
import { PreviewCanvas } from './components/PreviewCanvas'
import { EFFECTS } from './effects/registry'
import { EngineClient } from './engine/client'
import type { PixelBuffer } from './engine/pixels'
import type { RenderTarget } from './engine/protocol'
import { decodeImage } from './image/decode'
import { baseName, downloadBlob } from './image/download'
import { fitWithin, PREVIEW_MAX_SIDE } from './image/sizing'
import { checkFile } from './image/validateFile'
import { initialProject, updateLayer, type LayerState, type ProjectState } from './state/project'

interface Photo {
  name: string
  width: number
  height: number
}

function App() {
  const engineRef = useRef<EngineClient | null>(null)
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [preview, setPreview] = useState<PixelBuffer | null>(null)
  const [project, setProject] = useState<ProjectState>(initialProject)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    const engine = new EngineClient(setPreview, setError)
    engineRef.current = engine
    return () => {
      engine.dispose()
      engineRef.current = null
    }
  }, [])

  // Re-render the preview whenever the photo or any layer setting changes.
  useEffect(() => {
    if (photo) engineRef.current?.requestPreview(project.layers)
  }, [photo, project])

  const openFile = useCallback(async (file: File) => {
    const engine = engineRef.current
    if (!engine) return
    setError(null)
    const check = checkFile(file)
    if (!check.ok) {
      setError(check.message)
      return
    }
    setBusy('Opening photo…')
    try {
      const bitmap = await decodeImage(file)
      const { width, height } = bitmap
      const previewSize = fitWithin(width, height, PREVIEW_MAX_SIDE)
      await engine.load(bitmap, previewSize.width, previewSize.height)
      setPhoto({ name: file.name, width, height })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That photo could not be opened.')
    } finally {
      setBusy(null)
    }
  }, [])

  const exportPng = useCallback(
    async (target: RenderTarget, filename: string) => {
      const engine = engineRef.current
      if (!engine) return
      setError(null)
      setBusy('Rendering full resolution…')
      try {
        downloadBlob(await engine.exportPng(project.layers, target), filename)
      } catch (err) {
        setError(err instanceof Error ? `Export failed: ${err.message}` : 'Export failed.')
      } finally {
        setBusy(null)
      }
    },
    [project],
  )

  const changeLayer = (effectId: string, change: Partial<Omit<LayerState, 'effectId'>>) =>
    setProject((p) => updateLayer(p, effectId, change))

  const anyEnabled = project.layers.some((l) => l.enabled)
  const base = photo ? baseName(photo.name) : 'photo'

  return (
    <div className="app">
      <header className="app-header">
        <h1>Photo Effects</h1>
        <PhotoPicker onFile={openFile} disabled={busy !== null} />
      </header>

      {error && (
        <p className="message error" role="alert">
          {error}
        </p>
      )}
      {busy && (
        <p className="message" role="status">
          {busy}
        </p>
      )}

      <div className="workspace">
        <main className="stage">
          {photo && preview ? (
            <>
              <PreviewCanvas pixels={preview} />
              <p className="photo-info">
                {photo.name}, {photo.width} × {photo.height}. Preview is scaled down; exports are full size.
              </p>
            </>
          ) : (
            <p className="empty">Choose a photo to start.</p>
          )}
        </main>

        <aside className="sidebar">
          {EFFECTS.map((effect) => {
            const layer = project.layers.find((l) => l.effectId === effect.id)
            if (!layer) return null
            return (
              <EffectPanel
                key={effect.id}
                effect={effect}
                layer={layer}
                onChange={(change) => changeLayer(effect.id, change)}
                exportDisabled={!photo || busy !== null}
                onExportLayer={() => exportPng({ kind: 'layer', effectId: effect.id }, `${base}-${effect.id}.png`)}
              />
            )
          })}
          <button
            type="button"
            className="primary"
            disabled={!photo || !anyEnabled || busy !== null}
            onClick={() => exportPng({ kind: 'composite' }, `${base}-combined.png`)}
          >
            Export combined image (PNG)
          </button>
        </aside>
      </div>
    </div>
  )
}

export default App
