import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { AddEffectMenu } from './components/AddEffectMenu'
import { ColumnResizer } from './components/ColumnResizer'
import { Icon } from './components/Icon'
import type { LayerChange } from './components/LayerControls'
import { LayerList } from './components/LayerList'
import { PhotoPicker } from './components/PhotoPicker'
import { PreviewCanvas } from './components/PreviewCanvas'
import { Sidebar } from './components/Sidebar'
import { UserSettingsMenu } from './components/UserSettingsMenu'
import { EFFECTS } from './effects/registry'
import { EngineClient } from './engine/client'
import type { PixelBuffer } from './engine/pixels'
import type { RenderTarget } from './engine/protocol'
import { decodeImage } from './image/decode'
import { baseName, downloadBlob } from './image/download'
import { fitWithin, PREVIEW_MAX_SIDE } from './image/sizing'
import { checkFile } from './image/validateFile'
import { columnWidth, MIN_COLUMN_PX, MIN_VIEWER_PX } from './layout/split'
import { useSidebarLayout } from './layout/useSidebarLayout'
import { useWindowWidth } from './layout/useWindowWidth'
import {
  addLayer,
  hasLayer,
  initialProject,
  moveLayer,
  removeLayer,
  updateLayer,
  type ProjectState,
} from './state/project'
import { useUserSettings } from './userSettings/useUserSettings'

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
  const [menuOpen, setMenuOpen] = useState(false)
  const [openLayerId, setOpenLayerId] = useState<string | null>(null)
  const [layout, setLayout] = useSidebarLayout()
  const [userSettings, setUserSettings, colorMode] = useUserSettings()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const windowPx = useWindowWidth()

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

  const changeLayer = (effectId: string, change: LayerChange) => setProject((p) => updateLayer(p, effectId, change))

  const addEffect = (effectId: string) => {
    setProject((p) => addLayer(p, effectId))
    setOpenLayerId(effectId)
    setLayout((l) => ({ ...l, layersOpen: true }))
    setMenuOpen(false)
  }

  const removeEffect = (effectId: string) => {
    setProject((p) => removeLayer(p, effectId))
    setOpenLayerId((id) => (id === effectId ? null : id))
  }

  const anyVisible = project.layers.some((l) => l.enabled)
  const base = photo ? baseName(photo.name) : 'photo'
  const exportDisabled = !photo || busy !== null
  const sidebarPx = columnWidth(layout.columnFraction, windowPx)
  const appStyle = { '--sidebar-width': `${sidebarPx}px` } as CSSProperties

  return (
    <div className="app" style={appStyle}>
      <aside className="sidebar">
        <header className="app-header">
          <h1 className="app-title">Photo Effects</h1>
          <button
            type="button"
            className="icon-button"
            aria-label="User settings"
            title="User settings"
            onClick={() => setSettingsOpen(true)}
          >
            <Icon name="settings" />
          </button>
        </header>
        <Sidebar
          layout={layout}
          onLayoutChange={(change) => setLayout((l) => ({ ...l, ...change }))}
          layerCount={project.layers.length}
          controls={
            <div className="tool-row">
              <PhotoPicker onFile={openFile} disabled={busy !== null} />
              <button
                type="button"
                className="tool-button"
                title="Export the photo with all visible layers as a full-size PNG"
                disabled={exportDisabled || !anyVisible}
                onClick={() => exportPng({ kind: 'composite' }, `${base}-combined.png`)}
              >
                <Icon name="download" />
                Export
              </button>
            </div>
          }
          layerActions={
            <button type="button" className="add-effect-badge" onClick={() => setMenuOpen(true)}>
              <Icon name="plus" />
              Add effect
            </button>
          }
          layers={
            <LayerList
              layers={project.layers}
              openId={openLayerId}
              onToggleOpen={(id) => setOpenLayerId((current) => (current === id ? null : id))}
              onChange={changeLayer}
              onMove={(id, direction) => setProject((p) => moveLayer(p, id, direction))}
              onRemove={removeEffect}
              onExportLayer={(id) => exportPng({ kind: 'layer', effectId: id }, `${base}-${id}.png`)}
              exportDisabled={exportDisabled}
            />
          }
        />
      </aside>

      <ColumnResizer
        widthPx={sidebarPx}
        minPx={MIN_COLUMN_PX}
        maxPx={Math.max(MIN_COLUMN_PX, windowPx - MIN_VIEWER_PX)}
        onResize={(px) => setLayout((l) => ({ ...l, columnFraction: columnWidth(px / windowPx, windowPx) / windowPx }))}
      />

      <main className="viewer">
        <div className="viewer-messages">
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
        </div>
        <div className="stage">
          {photo && preview ? (
            <PreviewCanvas pixels={preview} />
          ) : (
            <p className="empty">Choose a photo to start.</p>
          )}
        </div>
        {photo && (
          <p className="photo-info">
            {photo.name}, {photo.width} × {photo.height}. Preview is scaled down; exports are full size.
          </p>
        )}
      </main>

      <AddEffectMenu
        open={menuOpen}
        effects={EFFECTS}
        isAdded={(id) => hasLayer(project, id)}
        onAdd={addEffect}
        onClose={() => setMenuOpen(false)}
      />

      <UserSettingsMenu
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={userSettings}
        onChange={setUserSettings}
        mode={colorMode}
      />
    </div>
  )
}

export default App
