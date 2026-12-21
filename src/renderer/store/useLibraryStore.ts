import { create } from 'zustand'
import { nanoid } from 'nanoid'
import type { MeasureRange, NoteDisplayMode } from '@core/music'
import {
  clampCursor,
  copySelectedBeats,
  deleteSelectedBeats,
  isBeatInCell,
  normalizeBeatSelection,
  pasteBeatsAtCursor,
  pickDefaultCellForBeat,
  sanitizeLickCells,
  selectAllLickBeats,
  type BeatSelection,
  type EditorCursor
} from '@core/notation'
import {
  STANDARD_TUNING,
  createNewLick,
  resolveLickSettings,
  type Beat,
  type CellBeatRef,
  type Lick,
  type TechoDefaults,
  type TechoFile
} from '@core/schema'
import { DEFAULT_THEME_ID, isValidThemeId, type ThemeId } from '@core/theme'
import type { TechoSummary } from '../../preload/api'

const MAX_UNDO_HISTORY = 100
const DEFAULT_CURSOR: EditorCursor = { measureIndex: 0, beatIndex: 0, string: 1 }

const THEME_STORAGE_KEY = 'licktecho:theme'
const LEGACY_THEME_STORAGE_KEY = 'fretlens:theme'
const SCORE_ZOOM_STORAGE_KEY = 'licktecho:scoreZoom'
const LEGACY_SCORE_ZOOM_STORAGE_KEY = 'fretlens:scoreZoom'
const SCORE_AUTO_WRAP_STORAGE_KEY = 'licktecho:scoreAutoWrap'
const LEGACY_SCORE_AUTO_WRAP_STORAGE_KEY = 'fretlens:scoreAutoWrap'
const HEADER_EXPANDED_STORAGE_KEY = 'licktecho:headerExpanded'
const LEGACY_HEADER_EXPANDED_STORAGE_KEY = 'fretlens:headerExpanded'
const MIN_SCORE_ZOOM = 0.4
const MAX_SCORE_ZOOM = 1.8

function readStorageWithLegacy(key: string, legacyKey: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage.getItem(key) ?? localStorage.getItem(legacyKey)
  } catch {
    return null
  }
}

function clampScoreZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1
  return Math.round(Math.max(MIN_SCORE_ZOOM, Math.min(MAX_SCORE_ZOOM, zoom)) * 100) / 100
}

function getInitialScoreZoom(): number {
  const raw = readStorageWithLegacy(SCORE_ZOOM_STORAGE_KEY, LEGACY_SCORE_ZOOM_STORAGE_KEY)
  if (!raw) return 1
  return clampScoreZoom(Number(raw))
}

function getInitialScoreAutoWrap(): boolean {
  const raw = readStorageWithLegacy(
    SCORE_AUTO_WRAP_STORAGE_KEY,
    LEGACY_SCORE_AUTO_WRAP_STORAGE_KEY
  )
  if (raw === null) return true
  return raw !== 'false'
}

function getInitialHeaderExpanded(): boolean {
  const raw = readStorageWithLegacy(
    HEADER_EXPANDED_STORAGE_KEY,
    LEGACY_HEADER_EXPANDED_STORAGE_KEY
  )
  return raw === 'true'
}

function applyThemeToDom(theme: ThemeId): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme
  }
}

function getInitialTheme(): ThemeId {
  const saved = readStorageWithLegacy(THEME_STORAGE_KEY, LEGACY_THEME_STORAGE_KEY)
  const theme = isValidThemeId(saved) ? saved : DEFAULT_THEME_ID
  applyThemeToDom(theme)
  return theme
}

export type AppMode = 'edit' | 'preview'
export type ScoreView = 'tablature' | 'staff' | 'both'
export type DisplayMode = NoteDisplayMode
export type SaveStatus = 'saved' | 'saving' | 'dirty' | 'error'

export interface PreviewSelectedNote {
  measureIndex: number
  beatIndex: number
  string: number
  fret: number
  midi: number
  activeChord?: string
}

export type CellPromptState =
  | { mode: 'create'; start: CellBeatRef; end: CellBeatRef }
  | { mode: 'edit'; cellId: string }

interface LibraryState {
  libraryDir: string
  techos: TechoSummary[]
  activeFilePath: string | null
  activeTecho: TechoFile | null
  activeLickId: string | null
  saveStatus: SaveStatus
  errorMessage: string | null
  loading: boolean

  mode: AppMode
  scoreView: ScoreView
  scoreDisplayMode: DisplayMode
  fretboardDisplayMode: DisplayMode
  scoreZoom: number
  scoreAutoWrap: boolean
  headerExpanded: boolean
  sidebarOpen: boolean
  fretboardOpen: boolean
  jsonDrawerOpen: boolean
  searchQuery: string
  theme: ThemeId
  cursor: EditorCursor
  beatSelection: BeatSelection | null
  clipboardBeats: Beat[]
  undoStack: TechoFile[]
  redoStack: TechoFile[]
  chordPromptOpen: boolean
  cellPrompt: CellPromptState | null
  colorCoding: boolean
  showOctaves: boolean
  showScaleOverlay: boolean
  showChordOverlay: boolean
  showLickOverlay: boolean
  selectedPreviewNote: PreviewSelectedNote | null
  previewRange: MeasureRange | null
  activePreviewCellId: string | null

  init: () => Promise<void>
  setTheme: (theme: ThemeId) => Promise<void>
  chooseLibraryDir: () => Promise<void>
  refreshTechos: () => Promise<void>
  selectTecho: (filePath: string) => Promise<void>
  createTecho: (title?: string) => Promise<void>
  duplicateTecho: (filePath: string) => Promise<void>
  deleteTecho: (filePath: string) => Promise<void>
  saveActiveTecho: () => Promise<void>
  revealActiveTecho: () => Promise<void>

  updateTechoMeta: (patch: Partial<Pick<TechoFile, 'title' | 'author' | 'tags' | 'notes'>>) => void
  updateTechoDefaults: (patch: Partial<TechoDefaults>) => void

  selectLick: (id: string) => void
  addLick: () => void
  duplicateLick: (id: string) => void
  deleteLick: (id: string) => void
  reorderLick: (id: string, direction: 'up' | 'down') => void
  updateLick: (id: string, patch: Partial<Lick>) => void

  setCursor: (cursor: EditorCursor) => void
  setBeatSelection: (selection: BeatSelection | null) => void
  clearBeatSelection: () => void
  selectAllBeats: () => void
  copySelection: () => boolean
  cutSelection: () => boolean
  pasteClipboard: () => boolean
  setChordPromptOpen: (open: boolean) => void
  openCreateCellPrompt: () => void
  openEditCellPrompt: (cellId: string) => void
  closeCellPrompt: () => void
  applyLickEdit: (
    mutator: (
      lick: Lick,
      techo: TechoFile
    ) => { lick: Lick; cursor?: EditorCursor; selection?: BeatSelection | null } | Lick
  ) => void
  undo: () => void
  redo: () => void

  setMode: (mode: AppMode) => void
  setScoreView: (view: ScoreView) => void
  setScoreDisplayMode: (mode: DisplayMode) => void
  setFretboardDisplayMode: (mode: DisplayMode) => void
  setScoreZoom: (zoom: number) => void
  toggleScoreAutoWrap: () => void
  setHeaderExpanded: (expanded: boolean) => void
  toggleHeaderExpanded: () => void
  toggleSidebar: () => void
  toggleFretboard: () => void
  toggleJsonDrawer: () => void
  setSearchQuery: (q: string) => void
  clearError: () => void

  toggleColorCoding: () => void
  toggleShowOctaves: () => void
  toggleShowScaleOverlay: () => void
  toggleShowChordOverlay: () => void
  toggleShowLickOverlay: () => void
  setSelectedPreviewNote: (note: PreviewSelectedNote | null) => void
  selectPreviewMeasure: (measureIndex: number, extendRange?: boolean) => void
  selectPreviewCell: (cellId: string | null) => void
  clearPreviewSelection: () => void
}

let saveTimer: ReturnType<typeof setTimeout> | null = null

function scheduleAutoSave(saveFn: () => Promise<void>): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    void saveFn()
  }, 450)
}

function cancelPendingAutoSave(): void {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  libraryDir: '',
  techos: [],
  activeFilePath: null,
  activeTecho: null,
  activeLickId: null,
  saveStatus: 'saved',
  errorMessage: null,
  loading: true,

  mode: 'edit',
  scoreView: 'both',
  scoreDisplayMode: 'fret',
  fretboardDisplayMode: 'note',
  scoreZoom: getInitialScoreZoom(),
  scoreAutoWrap: getInitialScoreAutoWrap(),
  headerExpanded: getInitialHeaderExpanded(),
  sidebarOpen: true,
  fretboardOpen: true,
  jsonDrawerOpen: false,
  searchQuery: '',
  theme: getInitialTheme(),
  cursor: DEFAULT_CURSOR,
  beatSelection: null,
  clipboardBeats: [],
  undoStack: [],
  redoStack: [],
  chordPromptOpen: false,
  cellPrompt: null,
  colorCoding: true,
  showOctaves: false,
  showScaleOverlay: true,
  showChordOverlay: true,
  showLickOverlay: true,
  selectedPreviewNote: null,
  previewRange: null,
  activePreviewCellId: null,

  init: async () => {
    set({ loading: true, errorMessage: null })
    try {
      const [libraryDir, techos, persistedTheme] = await Promise.all([
        window.licktecho.getLibraryDir(),
        window.licktecho.listTechos(),
        window.licktecho.getTheme()
      ])
      const resolvedTheme = isValidThemeId(persistedTheme) ? persistedTheme : DEFAULT_THEME_ID
      applyThemeToDom(resolvedTheme)
      try {
        localStorage.setItem(THEME_STORAGE_KEY, resolvedTheme)
      } catch {
        // ignore storage errors
      }
      set({ libraryDir, techos, theme: resolvedTheme })

      const firstValid = techos.find((t) => !t.error)
      if (firstValid) {
        await get().selectTecho(firstValid.filePath)
      }
    } catch (err) {
      set({
        errorMessage: err instanceof Error ? err.message : '初始化乐句库失败'
      })
    } finally {
      set({ loading: false })
    }
  },

  setTheme: async (theme: ThemeId) => {
    applyThemeToDom(theme)
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // ignore storage errors
    }
    set({ theme })
    try {
      await window.licktecho.setTheme(theme)
    } catch (err) {
      set({
        errorMessage: err instanceof Error ? err.message : '保存主题设置失败'
      })
    }
  },

  chooseLibraryDir: async () => {
    try {
      const result = await window.licktecho.chooseLibraryDir()
      if (!result) return

      cancelPendingAutoSave()
      set({
        libraryDir: result.libraryDir,
        techos: result.techos,
        activeFilePath: null,
        activeTecho: null,
        activeLickId: null,
        saveStatus: 'saved',
        errorMessage: null,
        undoStack: [],
        redoStack: [],
        cursor: DEFAULT_CURSOR,
        chordPromptOpen: false,
        selectedPreviewNote: null,
        previewRange: null
      })

      const firstValid = result.techos.find((t) => !t.error)
      if (firstValid) {
        await get().selectTecho(firstValid.filePath)
      }
    } catch (err) {
      set({
        errorMessage: err instanceof Error ? err.message : '切换工作目录失败'
      })
    }
  },

  refreshTechos: async () => {
    const techos = await window.licktecho.listTechos()
    set({ techos })
  },

  selectTecho: async (filePath: string) => {
    const { saveStatus, activeFilePath } = get()
    if (activeFilePath === filePath) return

    if (saveStatus === 'dirty') {
      cancelPendingAutoSave()
      await get().saveActiveTecho()
    }

    try {
      const techo = await window.licktecho.loadTecho(filePath)
      const firstLick = techo.licks[0] ?? null
      set({
        activeFilePath: filePath,
        activeTecho: techo,
        activeLickId: firstLick?.id ?? null,
        saveStatus: 'saved',
        errorMessage: null,
        undoStack: [],
        redoStack: [],
        cursor: firstLick ? clampCursor(firstLick, DEFAULT_CURSOR) : DEFAULT_CURSOR,
        beatSelection: null,
        chordPromptOpen: false,
        cellPrompt: null,
        selectedPreviewNote: null,
        previewRange: null,
        activePreviewCellId: null
      })
    } catch (err) {
      set({
        errorMessage: err instanceof Error ? err.message : '读取 Techo 文件失败'
      })
    }
  },

  createTecho: async (title = '新建 Techo') => {
    if (get().saveStatus === 'dirty') {
      cancelPendingAutoSave()
      await get().saveActiveTecho()
    }

    try {
      const { filePath, techo } = await window.licktecho.createTecho(title)
      const techos = await window.licktecho.listTechos()
      const firstLick = techo.licks[0] ?? null
      set({
        techos,
        activeFilePath: filePath,
        activeTecho: techo,
        activeLickId: firstLick?.id ?? null,
        saveStatus: 'saved',
        errorMessage: null,
        undoStack: [],
        redoStack: [],
        cursor: firstLick ? clampCursor(firstLick, DEFAULT_CURSOR) : DEFAULT_CURSOR,
        beatSelection: null,
        chordPromptOpen: false,
        cellPrompt: null,
        selectedPreviewNote: null,
        previewRange: null,
        activePreviewCellId: null
      })
    } catch (err) {
      set({
        errorMessage: err instanceof Error ? err.message : '新建 Techo 失败'
      })
    }
  },

  duplicateTecho: async (filePath: string) => {
    try {
      const { filePath: newPath, techo } = await window.licktecho.duplicateTecho(filePath)
      const techos = await window.licktecho.listTechos()
      set({
        techos,
        activeFilePath: newPath,
        activeTecho: techo,
        activeLickId: techo.licks[0]?.id ?? null,
        saveStatus: 'saved',
        errorMessage: null
      })
    } catch (err) {
      set({
        errorMessage: err instanceof Error ? err.message : '复制 Techo 失败'
      })
    }
  },

  deleteTecho: async (filePath: string) => {
    try {
      if (get().activeFilePath === filePath) {
        cancelPendingAutoSave()
      }
      await window.licktecho.deleteTecho(filePath)
      const techos = await window.licktecho.listTechos()
      const wasActive = get().activeFilePath === filePath

      if (wasActive) {
        set({
          techos,
          activeFilePath: null,
          activeTecho: null,
          activeLickId: null,
          saveStatus: 'saved'
        })
        const nextValid = techos.find((t) => !t.error)
        if (nextValid) {
          await get().selectTecho(nextValid.filePath)
        }
      } else {
        set({ techos })
      }
    } catch (err) {
      set({
        errorMessage: err instanceof Error ? err.message : '删除 Techo 失败'
      })
    }
  },

  saveActiveTecho: async () => {
    cancelPendingAutoSave()
    const savingFilePath = get().activeFilePath
    const savingTecho = get().activeTecho
    if (!savingFilePath || !savingTecho) return

    set({ saveStatus: 'saving', errorMessage: null })
    try {
      const { techo } = await window.licktecho.saveTecho(savingFilePath, savingTecho)
      const techos = await window.licktecho.listTechos()

      const sentCells = savingTecho.licks.some((l) => (l.cells?.length ?? 0) > 0)
      const returnedCells = techo.licks.some((l) => (l.cells?.length ?? 0) > 0)
      if (sentCells && !returnedCells) {
        set({
          techos,
          saveStatus: 'error',
          errorMessage:
            '当前运行的主进程版本过旧，保存时未保留 Cell 数据。请完全退出后重新启动 pnpm dev。'
        })
        return
      }

      const isLatest =
        get().activeFilePath === savingFilePath && get().activeTecho === savingTecho
      if (isLatest) {
        set({
          activeTecho: { ...savingTecho, updatedAt: techo.updatedAt },
          techos,
          saveStatus: 'saved'
        })
      } else {
        set({ techos })
      }
    } catch (err) {
      set({
        saveStatus: 'error',
        errorMessage: err instanceof Error ? err.message : '保存失败'
      })
    }
  },

  revealActiveTecho: async () => {
    const { activeFilePath } = get()
    if (!activeFilePath) return
    try {
      await window.licktecho.revealInFinder(activeFilePath)
    } catch (err) {
      set({
        errorMessage: err instanceof Error ? err.message : '无法在 Finder 中打开'
      })
    }
  },

  updateTechoMeta: (patch) => {
    const { activeTecho } = get()
    if (!activeTecho) return
    set({
      activeTecho: { ...activeTecho, ...patch },
      saveStatus: 'dirty'
    })
    scheduleAutoSave(get().saveActiveTecho)
  },

  updateTechoDefaults: (patch) => {
    const { activeTecho } = get()
    if (!activeTecho) return
    set({
      activeTecho: {
        ...activeTecho,
        defaults: {
          tuning: [...STANDARD_TUNING],
          ...activeTecho.defaults,
          ...patch
        }
      },
      saveStatus: 'dirty'
    })
    scheduleAutoSave(get().saveActiveTecho)
  },

  selectLick: (id) => {
    const { activeTecho } = get()
    const target = activeTecho?.licks.find((l) => l.id === id)
    set({
      activeLickId: id,
      cursor: target ? clampCursor(target, DEFAULT_CURSOR) : DEFAULT_CURSOR,
      beatSelection: null,
      chordPromptOpen: false,
      cellPrompt: null,
      selectedPreviewNote: null,
      previewRange: null,
      activePreviewCellId: null
    })
  },

  addLick: () => {
    const { activeTecho, activeLickId } = get()
    if (!activeTecho) return
    const nextNum = activeTecho.licks.length + 1
    const sourceLick =
      activeTecho.licks.find((l) => l.id === activeLickId) ?? activeTecho.licks[0] ?? null
    const baseSettings = sourceLick ? resolveLickSettings(activeTecho, sourceLick) : null
    const lick = createNewLick({
      title: `Lick ${nextNum}`,
      tuning: baseSettings ? [...baseSettings.tuning] : [...STANDARD_TUNING],
      capo: baseSettings?.capo ?? 0,
      bpm: baseSettings?.bpm ?? 100,
      timeSignature: baseSettings?.timeSignature ?? '4/4'
    })
    set({
      activeTecho: {
        ...activeTecho,
        licks: [...activeTecho.licks, lick]
      },
      activeLickId: lick.id,
      saveStatus: 'dirty'
    })
    scheduleAutoSave(get().saveActiveTecho)
  },

  duplicateLick: (id) => {
    const { activeTecho } = get()
    if (!activeTecho) return
    const index = activeTecho.licks.findIndex((l) => l.id === id)
    if (index === -1) return

    const source = activeTecho.licks[index]
    const copy: Lick = {
      ...structuredClone(source),
      id: `lick_${nanoid(8)}`,
      title: `${source.title} 副本`
    }
    const nextLicks = [...activeTecho.licks]
    nextLicks.splice(index + 1, 0, copy)

    set({
      activeTecho: { ...activeTecho, licks: nextLicks },
      activeLickId: copy.id,
      saveStatus: 'dirty'
    })
    scheduleAutoSave(get().saveActiveTecho)
  },

  deleteLick: (id) => {
    const { activeTecho, activeLickId } = get()
    if (!activeTecho) return
    const nextLicks = activeTecho.licks.filter((l) => l.id !== id)
    let nextActiveId = activeLickId
    if (activeLickId === id) {
      const oldIdx = activeTecho.licks.findIndex((l) => l.id === id)
      nextActiveId = nextLicks[Math.min(oldIdx, nextLicks.length - 1)]?.id ?? null
    }

    set({
      activeTecho: { ...activeTecho, licks: nextLicks },
      activeLickId: nextActiveId,
      saveStatus: 'dirty'
    })
    scheduleAutoSave(get().saveActiveTecho)
  },

  reorderLick: (id, direction) => {
    const { activeTecho } = get()
    if (!activeTecho) return
    const idx = activeTecho.licks.findIndex((l) => l.id === id)
    if (idx === -1) return

    const targetIdx = direction === 'up' ? idx - 1 : idx + 1
    if (targetIdx < 0 || targetIdx >= activeTecho.licks.length) return

    const nextLicks = [...activeTecho.licks]
    const [item] = nextLicks.splice(idx, 1)
    nextLicks.splice(targetIdx, 0, item)

    set({
      activeTecho: { ...activeTecho, licks: nextLicks },
      saveStatus: 'dirty'
    })
    scheduleAutoSave(get().saveActiveTecho)
  },

  updateLick: (id, patch) => {
    const { activeTecho } = get()
    if (!activeTecho) return
    const nextLicks = activeTecho.licks.map((lick) =>
      lick.id === id ? { ...lick, ...patch } : lick
    )
    set({
      activeTecho: { ...activeTecho, licks: nextLicks },
      saveStatus: 'dirty'
    })
    scheduleAutoSave(get().saveActiveTecho)
  },

  setCursor: (cursor) => {
    const { activeTecho, activeLickId } = get()
    const lick = activeTecho?.licks.find((l) => l.id === activeLickId)
    set({
      cursor: lick ? clampCursor(lick, cursor) : cursor
    })
  },

  setBeatSelection: (beatSelection) => set({ beatSelection }),

  clearBeatSelection: () => {
    if (get().beatSelection !== null) {
      set({ beatSelection: null })
    }
  },

  selectAllBeats: () => {
    const { activeTecho, activeLickId, cursor } = get()
    const lick = activeTecho?.licks.find((l) => l.id === activeLickId)
    if (!lick) return
    const all = selectAllLickBeats(lick)
    if (!all) return
    set({
      beatSelection: all,
      cursor: clampCursor(lick, {
        measureIndex: all.focus.measureIndex,
        beatIndex: all.focus.beatIndex,
        string: cursor.string
      })
    })
  },

  copySelection: () => {
    const { activeTecho, activeLickId, beatSelection, cursor } = get()
    const lick = activeTecho?.licks.find((l) => l.id === activeLickId)
    if (!lick) return false
    const safe = clampCursor(lick, cursor)
    const targetSelection: BeatSelection = beatSelection ?? {
      anchor: { measureIndex: safe.measureIndex, beatIndex: safe.beatIndex },
      focus: { measureIndex: safe.measureIndex, beatIndex: safe.beatIndex }
    }
    const copied = copySelectedBeats(lick, targetSelection)
    if (copied.length === 0) return false
    set({ clipboardBeats: copied })
    return true
  },

  cutSelection: () => {
    const { activeTecho, activeLickId, beatSelection, cursor } = get()
    const lick = activeTecho?.licks.find((l) => l.id === activeLickId)
    if (!lick) return false
    const safe = clampCursor(lick, cursor)
    const targetSelection: BeatSelection = beatSelection ?? {
      anchor: { measureIndex: safe.measureIndex, beatIndex: safe.beatIndex },
      focus: { measureIndex: safe.measureIndex, beatIndex: safe.beatIndex }
    }
    const copied = copySelectedBeats(lick, targetSelection)
    if (copied.length === 0) return false
    set({ clipboardBeats: copied })
    get().applyLickEdit((curLick) =>
      deleteSelectedBeats(curLick, targetSelection, 'remove-beats', safe.string)
    )
    return true
  },

  pasteClipboard: () => {
    const { clipboardBeats, cursor, beatSelection, activeTecho, activeLickId } = get()
    if (clipboardBeats.length === 0) return false
    const lick = activeTecho?.licks.find((l) => l.id === activeLickId)
    if (!lick) return false
    get().applyLickEdit((curLick) =>
      pasteBeatsAtCursor(curLick, cursor, clipboardBeats, beatSelection)
    )
    return true
  },

  setChordPromptOpen: (chordPromptOpen) =>
    set((s) => ({
      chordPromptOpen,
      cellPrompt: chordPromptOpen ? null : s.cellPrompt
    })),

  openCreateCellPrompt: () => {
    const { activeTecho, activeLickId, mode, beatSelection, cursor } = get()
    if (mode !== 'edit') return
    const lick = activeTecho?.licks.find((l) => l.id === activeLickId)
    if (!lick) return

    let start: CellBeatRef
    let end: CellBeatRef
    if (beatSelection) {
      const range = normalizeBeatSelection(lick, beatSelection)
      start = { measure: range.start.measureIndex, beat: range.start.beatIndex }
      end = { measure: range.end.measureIndex, beat: range.end.beatIndex }
    } else {
      const safe = clampCursor(lick, cursor)
      start = { measure: safe.measureIndex, beat: safe.beatIndex }
      end = { measure: safe.measureIndex, beat: safe.beatIndex }
    }

    set({
      chordPromptOpen: false,
      cellPrompt: { mode: 'create', start, end }
    })
  },

  openEditCellPrompt: (cellId) => {
    set({
      chordPromptOpen: false,
      cellPrompt: { mode: 'edit', cellId }
    })
  },

  closeCellPrompt: () => set({ cellPrompt: null }),

  applyLickEdit: (mutator) => {
    const { activeTecho, activeLickId, undoStack, cursor, beatSelection } = get()
    if (!activeTecho || !activeLickId) return

    const targetIdx = activeTecho.licks.findIndex((l) => l.id === activeLickId)
    if (targetIdx === -1) return

    const currentLick = activeTecho.licks[targetIdx]
    const result = mutator(currentLick, activeTecho)
    const rawUpdatedLick = 'lick' in result ? result.lick : result
    const updatedLick =
      rawUpdatedLick.cells && rawUpdatedLick.cells.length > 0
        ? sanitizeLickCells(rawUpdatedLick)
        : rawUpdatedLick
    const nextCursor = 'lick' in result && result.cursor ? result.cursor : cursor
    const nextSelection =
      'lick' in result && result.selection !== undefined ? result.selection : beatSelection

    const snapshot = structuredClone(activeTecho)
    const nextUndo = [...undoStack.slice(-(MAX_UNDO_HISTORY - 1)), snapshot]

    const nextLicks = [...activeTecho.licks]
    nextLicks[targetIdx] = updatedLick

    set({
      activeTecho: { ...activeTecho, licks: nextLicks },
      undoStack: nextUndo,
      redoStack: [],
      cursor: clampCursor(updatedLick, nextCursor),
      beatSelection: nextSelection,
      saveStatus: 'dirty'
    })
    scheduleAutoSave(get().saveActiveTecho)
  },

  undo: () => {
    const { undoStack, redoStack, activeTecho, activeLickId, cursor } = get()
    if (undoStack.length === 0 || !activeTecho) return

    const previous = undoStack[undoStack.length - 1]
    const nextUndo = undoStack.slice(0, -1)
    const nextRedo = [...redoStack, structuredClone(activeTecho)]

    const nextLickId = previous.licks.some((l) => l.id === activeLickId)
      ? activeLickId
      : (previous.licks[0]?.id ?? null)
    const nextLick = previous.licks.find((l) => l.id === nextLickId)

    set({
      activeTecho: previous,
      activeLickId: nextLickId,
      undoStack: nextUndo,
      redoStack: nextRedo,
      cursor: nextLick ? clampCursor(nextLick, cursor) : DEFAULT_CURSOR,
      beatSelection: null,
      saveStatus: 'dirty',
      chordPromptOpen: false,
      cellPrompt: null,
      activePreviewCellId: null
    })
    scheduleAutoSave(get().saveActiveTecho)
  },

  redo: () => {
    const { undoStack, redoStack, activeTecho, activeLickId, cursor } = get()
    if (redoStack.length === 0 || !activeTecho) return

    const next = redoStack[redoStack.length - 1]
    const nextRedo = redoStack.slice(0, -1)
    const nextUndo = [...undoStack, structuredClone(activeTecho)]

    const nextLickId = next.licks.some((l) => l.id === activeLickId)
      ? activeLickId
      : (next.licks[0]?.id ?? null)
    const nextLick = next.licks.find((l) => l.id === nextLickId)

    set({
      activeTecho: next,
      activeLickId: nextLickId,
      undoStack: nextUndo,
      redoStack: nextRedo,
      cursor: nextLick ? clampCursor(nextLick, cursor) : DEFAULT_CURSOR,
      beatSelection: null,
      saveStatus: 'dirty',
      chordPromptOpen: false,
      cellPrompt: null,
      activePreviewCellId: null
    })
    scheduleAutoSave(get().saveActiveTecho)
  },

  setMode: (mode) =>
    set((s) => ({
      mode,
      beatSelection: mode === 'preview' ? null : s.beatSelection,
      chordPromptOpen: mode === 'preview' ? false : s.chordPromptOpen,
      cellPrompt: mode === 'preview' ? null : s.cellPrompt,
      selectedPreviewNote: mode === 'edit' ? null : s.selectedPreviewNote,
      previewRange: mode === 'edit' ? null : s.previewRange,
      activePreviewCellId: mode === 'edit' ? null : s.activePreviewCellId
    })),
  setScoreView: (scoreView) => set({ scoreView }),
  setScoreDisplayMode: (scoreDisplayMode) => set({ scoreDisplayMode }),
  setFretboardDisplayMode: (fretboardDisplayMode) => set({ fretboardDisplayMode }),
  setScoreZoom: (zoom) => {
    const clamped = clampScoreZoom(zoom)
    try {
      localStorage.setItem(SCORE_ZOOM_STORAGE_KEY, String(clamped))
    } catch {
      // ignore storage errors
    }
    set({ scoreZoom: clamped })
  },
  toggleScoreAutoWrap: () => {
    const next = !get().scoreAutoWrap
    try {
      localStorage.setItem(SCORE_AUTO_WRAP_STORAGE_KEY, String(next))
    } catch {
      // ignore storage errors
    }
    set({ scoreAutoWrap: next })
  },
  setHeaderExpanded: (expanded) => {
    try {
      localStorage.setItem(HEADER_EXPANDED_STORAGE_KEY, String(expanded))
    } catch {
      // ignore storage errors
    }
    set({ headerExpanded: expanded })
  },
  toggleHeaderExpanded: () => {
    get().setHeaderExpanded(!get().headerExpanded)
  },
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  toggleFretboard: () => set((s) => ({ fretboardOpen: !s.fretboardOpen })),
  toggleJsonDrawer: () => set((s) => ({ jsonDrawerOpen: !s.jsonDrawerOpen })),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  clearError: () => set({ errorMessage: null }),

  toggleColorCoding: () => set((s) => ({ colorCoding: !s.colorCoding })),
  toggleShowOctaves: () => set((s) => ({ showOctaves: !s.showOctaves })),
  toggleShowScaleOverlay: () => set((s) => ({ showScaleOverlay: !s.showScaleOverlay })),
  toggleShowChordOverlay: () => set((s) => ({ showChordOverlay: !s.showChordOverlay })),
  toggleShowLickOverlay: () => set((s) => ({ showLickOverlay: !s.showLickOverlay })),

  setSelectedPreviewNote: (note) =>
    set((s) => {
      if (
        !note ||
        (s.selectedPreviewNote &&
          s.selectedPreviewNote.measureIndex === note.measureIndex &&
          s.selectedPreviewNote.beatIndex === note.beatIndex &&
          s.selectedPreviewNote.string === note.string &&
          s.selectedPreviewNote.fret === note.fret)
      ) {
        return { selectedPreviewNote: null, activePreviewCellId: null }
      }
      const lick = s.activeTecho?.licks.find((l) => l.id === s.activeLickId)
      const picked = lick
        ? pickDefaultCellForBeat(lick, note.measureIndex, note.beatIndex, s.activePreviewCellId)
        : null
      return {
        selectedPreviewNote: note,
        activePreviewCellId: picked?.id ?? null,
        previewRange: picked ? null : s.previewRange
      }
    }),

  selectPreviewMeasure: (measureIndex, extendRange = false) =>
    set((s) => {
      const cur = s.previewRange
      if (extendRange && cur) {
        return {
          activePreviewCellId: null,
          previewRange: {
            startMeasure: Math.min(cur.startMeasure, measureIndex),
            endMeasure: Math.max(cur.endMeasure, measureIndex)
          }
        }
      }
      if (
        cur &&
        cur.startMeasure === measureIndex &&
        cur.endMeasure === measureIndex
      ) {
        return { previewRange: null, activePreviewCellId: null }
      }
      return {
        activePreviewCellId: null,
        previewRange: { startMeasure: measureIndex, endMeasure: measureIndex }
      }
    }),

  selectPreviewCell: (cellId) =>
    set((s) => {
      if (!cellId || s.activePreviewCellId === cellId) {
        return { activePreviewCellId: null }
      }
      const lick = s.activeTecho?.licks.find((l) => l.id === s.activeLickId)
      const targetCell = lick?.cells?.find((c) => c.id === cellId)
      if (!targetCell) {
        return { activePreviewCellId: null }
      }
      const keepSelectedNote =
        s.selectedPreviewNote &&
        isBeatInCell(targetCell, s.selectedPreviewNote.measureIndex, s.selectedPreviewNote.beatIndex)
      return {
        activePreviewCellId: cellId,
        previewRange: null,
        selectedPreviewNote: keepSelectedNote ? s.selectedPreviewNote : null
      }
    }),

  clearPreviewSelection: () =>
    set({ selectedPreviewNote: null, previewRange: null, activePreviewCellId: null })
}))
