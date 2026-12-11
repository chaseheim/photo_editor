import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { addArea, removeArea, replaceArea, type AreaMask } from './areas/geometry'
import { AddEffectMenu } from './components/AddEffectMenu'
import { AreaEditor, type AreaSession } from './components/AreaEditor'
import { AreasModal } from './components/AreasModal'
import type { SelectedCell } from './components/CellControls'
import { ColumnResizer } from './components/ColumnResizer'
import { GridOverlay } from './components/GridOverlay'
import { Icon } from './components/Icon'
import type { LayerChange } from './components/LayerControls'
import { LayerList } from './components/LayerList'
import { maskText } from './components/maskText'
import { PhotoPicker } from './components/PhotoPicker'
import { PreviewCanvas } from './components/PreviewCanvas'
import { PreviewSizeDialog } from './components/PreviewSizeDialog'
import { Sidebar } from './components/Sidebar'
import { UserSettingsMenu } from './components/UserSettingsMenu'
import { gridLayout } from './effects/gridFx'
import { EFFECTS, getEffect, requireEffect } from './effects/registry'
import { EngineClient } from './engine/client'
import type { PixelBuffer } from './engine/pixels'
import type { RenderTarget } from './engine/protocol'
import { canvasFits } from './image/canvasLimit'
import { decodeImage } from './image/decode'
import { baseName, downloadBlob } from './image/download'
import {
  DEFAULT_PREVIEW_SIZE,
  getPreviewSize,
  previewChoices,
  resolvePreviewSize,
  shouldAskPreviewSize,
  type PreviewSizeId,
  type ResolvedPreviewSize,
} from './image/previewSizes'
import { fitWithin, PREVIEW_MAX_SIDE } from './image/sizing'
import { checkFile } from './image/validateFile'
import { columnWidth, MIN_COLUMN_PX, MIN_VIEWER_PX } from './layout/split'
import { useSidebarLayout } from './layout/useSidebarLayout'
import { useWindowWidth } from './layout/useWindowWidth'
import {
  addLayer,
  fitLayersToPhoto,
  hasLayer,
  initialProject,
  moveLayer,
  removeLayer,
  updateLayer,
  updateLayerSettings,
  type LayerState,
  type MaskTarget,
  type ProjectState,
} from './state/project'
import { useUserSettings } from './userSettings/useUserSettings'

interface Photo {
  name: string
  width: number
  height: number
  /** The preview size in use. */
  preview: ResolvedPreviewSize
  /** The size that was asked for, which may be bigger than `preview` if the browser couldn't draw it. */
  wanted: PreviewSizeId
}

/** A decoded photo waiting for the user to pick a preview size. */
/** One of a layer's area masks: where it shows, or where its effect takes material from. */
interface MaskRef {
  readonly effectId: string
  readonly target: MaskTarget
}

interface SizeQuestion {
  file: File
  bitmap: ImageBitmap
  purpose: 'open' | 'change'
  initial: PreviewSizeId
}

/** Wait this long before showing the rendering indicator, so quick renders don't flash it. */
const BUSY_INDICATOR_DELAY_MS = 150

/** "Preview: Detailed (2048 × 1365). Exports are full size." with a note if the browser forced a smaller size. */
function previewNote(photo: Photo): string {
  const { preview, wanted } = photo
  const size = `Preview: ${getPreviewSize(preview.id).label} (${preview.width} × ${preview.height})`
  const reduced = preview.reduced
    ? `, because this browser can't draw this photo at ${getPreviewSize(wanted).label} size`
    : ''
  const tail = preview.id === 'full' ? 'The preview matches the export exactly.' : 'Exports are full size.'
  return `${size}${reduced}. ${tail}`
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
  const [sizeQuestion, setSizeQuestion] = useState<SizeQuestion | null>(null)
  const [showRendering, setShowRendering] = useState(false)
  /** The layer mask whose Areas window is open. */
  const [areasFor, setAreasFor] = useState<MaskRef | null>(null)
  /** Drawing or adjusting an area on the photo. */
  const [areaSession, setAreaSession] = useState<AreaSession | null>(null)
  /** The GridFX cell selected on the photo. Only shown while that layer is open. */
  const [selectedCell, setSelectedCell] = useState<SelectedCell | null>(null)
  /** The open photo's file, kept so it can be reopened at another preview size. */
  const fileRef = useRef<File | null>(null)
  const windowPx = useWindowWidth()

  useEffect(() => {
    // Show the rendering indicator only for renders that take a moment, so quick ones don't flash it.
    let busyTimer: ReturnType<typeof setTimeout> | undefined
    const onPreviewBusy = (busy: boolean) => {
      clearTimeout(busyTimer)
      if (busy) busyTimer = setTimeout(() => setShowRendering(true), BUSY_INDICATOR_DELAY_MS)
      else setShowRendering(false)
    }
    const engine = new EngineClient({ onPreview: setPreview, onError: setError, onPreviewBusy })
    engineRef.current = engine
    return () => {
      clearTimeout(busyTimer)
      engine.dispose()
      engineRef.current = null
    }
  }, [])

  // While an area is being adjusted, the preview shows it as if it were confirmed.
  const previewLayers = useMemo(() => {
    if (areaSession?.phase !== 'adjust') return project.layers
    const { effectId, target, area, isNew } = areaSession
    return project.layers.map((l) =>
      l.effectId === effectId ? { ...l, [target]: isNew ? addArea(l[target], area) : replaceArea(l[target], area) } : l,
    )
  }, [project, areaSession])

  // Re-render the preview whenever the photo or any layer setting changes.
  useEffect(() => {
    if (photo) engineRef.current?.requestPreview(previewLayers)
  }, [photo, previewLayers])

  /** Load a decoded photo into the engine at the wanted preview size (or the nearest that works). */
  const loadPhoto = useCallback(async (file: File, bitmap: ImageBitmap, wanted: PreviewSizeId) => {
    const engine = engineRef.current
    if (!engine) {
      bitmap.close()
      return
    }
    const { width, height } = bitmap
    const preview = resolvePreviewSize(width, height, wanted, canvasFits)
    // Previews bigger than Standard show a quick Standard-size draft while sliders move.
    const draft =
      Math.max(preview.width, preview.height) > PREVIEW_MAX_SIDE ? fitWithin(width, height, PREVIEW_MAX_SIDE) : null
    setBusy('Opening photo…')
    try {
      await engine.load(bitmap, preview, draft)
      fileRef.current = file
      setPhoto({ name: file.name, width, height, preview, wanted })
      // Settings that depend on the photo's shape (GridFX's cell count) follow the new photo.
      setProject((p) => fitLayersToPhoto(p, { width, height }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That photo could not be opened.')
    } finally {
      setBusy(null)
    }
  }, [])

  const preferredSize = userSettings.previewSize

  const openFile = useCallback(
    async (file: File) => {
      setError(null)
      const check = checkFile(file)
      if (!check.ok) {
        setError(check.message)
        return
      }
      setBusy('Opening photo…')
      let bitmap: ImageBitmap
      try {
        bitmap = await decodeImage(file)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'That photo could not be opened.')
        setBusy(null)
        return
      }
      setBusy(null)
      if (preferredSize === 'ask' && shouldAskPreviewSize(bitmap.width, bitmap.height)) {
        setSizeQuestion({ file, bitmap, purpose: 'open', initial: DEFAULT_PREVIEW_SIZE })
      } else {
        await loadPhoto(file, bitmap, preferredSize === 'ask' ? DEFAULT_PREVIEW_SIZE : preferredSize)
      }
    },
    [loadPhoto, preferredSize],
  )

  /** Reopen the current photo's file and ask for a new preview size. Layers are kept. */
  const changePreviewSize = useCallback(async () => {
    const file = fileRef.current
    if (!file || !photo) return
    setError(null)
    setBusy('Opening photo…')
    try {
      const bitmap = await decodeImage(file)
      setSizeQuestion({ file, bitmap, purpose: 'change', initial: photo.preview.id })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That photo could not be opened again.')
    } finally {
      setBusy(null)
    }
  }, [photo])

  const answerSizeQuestion = (id: PreviewSizeId, remember: boolean) => {
    if (!sizeQuestion) return
    setSizeQuestion(null)
    if (remember) setUserSettings((s) => ({ ...s, previewSize: id }))
    void loadPhoto(sizeQuestion.file, sizeQuestion.bitmap, id)
  }

  const cancelSizeQuestion = () => {
    sizeQuestion?.bitmap.close()
    setSizeQuestion(null)
  }

  const sizeChoices = sizeQuestion
    ? previewChoices(sizeQuestion.bitmap.width, sizeQuestion.bitmap.height, canvasFits)
    : []
  const photoChoiceCount = photo ? previewChoices(photo.width, photo.height, () => true).length : 0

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

  const photoSize = useMemo(() => (photo ? { width: photo.width, height: photo.height } : null), [photo])

  const changeLayer = (effectId: string, { settings, ...change }: LayerChange) =>
    setProject((p) => {
      const next = settings ? updateLayerSettings(p, effectId, settings, photoSize) : p
      return Object.keys(change).length > 0 ? updateLayer(next, effectId, change) : next
    })

  const addEffect = (effectId: string) => {
    setProject((p) => fitLayersToPhoto(addLayer(p, effectId), photoSize))
    setOpenLayerId(effectId)
    setLayout((l) => ({ ...l, layersOpen: true }))
    setMenuOpen(false)
  }

  const removeEffect = (effectId: string) => {
    setProject((p) => removeLayer(p, effectId))
    setOpenLayerId((id) => (id === effectId ? null : id))
    setAreasFor((ref) => (ref?.effectId === effectId ? null : ref))
    setAreaSession((s) => (s?.effectId === effectId ? null : s))
  }

  const changeMask = ({ effectId, target }: MaskRef, change: (mask: AreaMask) => AreaMask) =>
    setProject((p) => {
      const layer = p.layers.find((l) => l.effectId === effectId)
      return layer ? updateLayer(p, effectId, { [target]: change(layer[target]) }) : p
    })

  /** Save the area being adjusted and go back to the Areas window. */
  const confirmArea = () => {
    if (areaSession?.phase === 'adjust') {
      const { area, isNew } = areaSession
      changeMask(areaSession, (m) => (isNew ? addArea(m, area) : replaceArea(m, area)))
    }
    setAreasFor(areaSession ? { effectId: areaSession.effectId, target: areaSession.target } : null)
    setAreaSession(null)
  }

  /** Drop the area being drawn or the changes to it. Only Confirm goes back to the Areas window. */
  const discardArea = () => setAreaSession(null)

  const areasLayer: LayerState | undefined = project.layers.find((l) => l.effectId === areasFor?.effectId)
  const sessionLayer: LayerState | undefined = project.layers.find((l) => l.effectId === areaSession?.effectId)
  // The open layer's grid, when its effect lets the user pick cells (GridFX).
  const gridLayer = project.layers.find((l) => l.effectId === openLayerId && getEffect(l.effectId)?.usesCells)
  const grid = gridLayer && photoSize ? gridLayout(gridLayer.settings, photoSize) : null
  // A selection the grid no longer has (after fewer cells) is dropped.
  const activeCell = grid && selectedCell && selectedCell.col < grid.cols && selectedCell.row < grid.rows ? selectedCell : null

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
              onToggleOpen={(id) => {
                setOpenLayerId((current) => (current === id ? null : id))
                setSelectedCell(null)
              }}
              onChange={changeLayer}
              onMove={(id, direction) => setProject((p) => moveLayer(p, id, direction))}
              onRemove={removeEffect}
              onOpenAreas={(effectId, target) => {
                setAreaSession(null)
                setAreasFor({ effectId, target })
              }}
              onExportLayer={(id) => exportPng({ kind: 'layer', effectId: id }, `${base}-${id}.png`)}
              exportDisabled={exportDisabled}
              selectedCell={activeCell}
              onSelectCell={setSelectedCell}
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
          {photo && preview && !areaSession && gridLayer && grid && (
            <GridOverlay
              layout={grid}
              aspect={photo.width / photo.height}
              cells={gridLayer.cells}
              selected={activeCell}
              onSelect={setSelectedCell}
            />
          )}
          {photo && preview && areaSession && sessionLayer && (
            <AreaEditor
              session={areaSession}
              aspect={photo.width / photo.height}
              others={sessionLayer[areaSession.target].areas.filter(
                (a) => areaSession.phase === 'draw' || a.id !== areaSession.area.id,
              )}
              modeHints={maskText(areaSession.effectId, areaSession.target).modeHints}
              onChange={setAreaSession}
              onConfirm={confirmArea}
              onDiscard={discardArea}
            />
          )}
          {photo && showRendering && (
            <p className="render-status" role="status">
              <Icon name="loader" />
              Rendering preview…
            </p>
          )}
        </div>
        {photo && (
          <p className="photo-info">
            {photo.name}, {photo.width} × {photo.height}. {previewNote(photo)}{' '}
            {photoChoiceCount > 1 && (
              <button
                type="button"
                className="link-button"
                disabled={busy !== null}
                onClick={() => void changePreviewSize()}
              >
                Change
              </button>
            )}
          </p>
        )}
      </main>

      {areasFor && areasLayer && (
        <AreasModal
          open={areaSession === null}
          layerName={requireEffect(areasLayer.effectId).name}
          {...maskText(areasFor.effectId, areasFor.target)}
          mask={areasLayer[areasFor.target]}
          canDraw={photo !== null && preview !== null && busy === null}
          onClose={() => setAreasFor(null)}
          onAdd={(kind) => {
            setAreaSession({ phase: 'draw', ...areasFor, kind, mode: 'include' })
            setAreasFor(null)
          }}
          onEdit={(areaId) => {
            const area = areasLayer[areasFor.target].areas.find((a) => a.id === areaId)
            if (!area) return
            setAreaSession({ phase: 'adjust', ...areasFor, area, isNew: false })
            setAreasFor(null)
          }}
          onDelete={(areaId) => changeMask(areasFor, (m) => removeArea(m, areaId))}
          onSoftnessChange={(softness) => changeMask(areasFor, (m) => ({ ...m, softness }))}
        />
      )}

      <AddEffectMenu
        open={menuOpen}
        effects={EFFECTS}
        isAdded={(id) => hasLayer(project, id)}
        onAdd={addEffect}
        onClose={() => setMenuOpen(false)}
      />

      {sizeQuestion && (
        <PreviewSizeDialog
          open
          purpose={sizeQuestion.purpose}
          photo={{ name: sizeQuestion.file.name, width: sizeQuestion.bitmap.width, height: sizeQuestion.bitmap.height }}
          choices={sizeChoices}
          initial={sizeQuestion.initial}
          onConfirm={answerSizeQuestion}
          onCancel={cancelSizeQuestion}
        />
      )}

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
