import { X } from 'lucide-react'
import { useEffect } from 'react'
import { resolveLickSettings } from '@core/schema'
import { FretboardDrawer } from '@renderer/components/fretboard/FretboardDrawer'
import { Sidebar } from '@renderer/components/sidebar/Sidebar'
import { TopToolbar } from '@renderer/components/toolbar/TopToolbar'
import { JsonDrawer } from '@renderer/components/workspace/JsonDrawer'
import { LickWorkspace } from '@renderer/components/workspace/LickWorkspace'
import { useLibraryStore } from '@renderer/store/useLibraryStore'
import { usePlaybackStore } from '@renderer/store/usePlaybackStore'

export function App() {
  const {
    init,
    loading,
    errorMessage,
    clearError,
    sidebarOpen,
    createTecho,
    saveActiveTecho,
    chooseLibraryDir,
    toggleSidebar,
    toggleJsonDrawer,
    activeTecho,
    activeLickId,
    mode,
    setMode,
    setScoreDisplayMode,
    clearPreviewSelection,
    selectAllBeats,
    copySelection,
    cutSelection,
    pasteClipboard,
    undo,
    redo
  } = useLibraryStore()

  const { togglePlayback, stopPlayback } = usePlaybackStore()

  useEffect(() => {
    stopPlayback()
  }, [activeTecho?.id, stopPlayback])

  useEffect(() => () => stopPlayback(), [stopPlayback])

  useEffect(() => {
    void init()
  }, [init])

  useEffect(() => {
    const isTextFocused = (): boolean => {
      const el = document.activeElement as HTMLElement | null
      return (
        el?.tagName === 'INPUT' ||
        el?.tagName === 'TEXTAREA' ||
        el?.tagName === 'SELECT' ||
        Boolean(el?.isContentEditable)
      )
    }

    const canRunBeatClipboardAction = (): boolean => {
      if (isTextFocused()) return false
      if (window.getSelection()?.toString()) return false
      const { mode: curMode, chordPromptOpen, cellPrompt } = useLibraryStore.getState()
      return curMode === 'edit' && !chordPromptOpen && cellPrompt === null
    }

    const unsubscribe = window.licktecho.onMenuAction((action) => {
      if (action === 'new-techo') {
        void createTecho()
      } else if (action === 'save') {
        void saveActiveTecho()
      } else if (action === 'open-library') {
        void chooseLibraryDir()
      } else if (action === 'undo') {
        if (isTextFocused()) {
          document.execCommand('undo')
        } else {
          undo()
        }
      } else if (action === 'redo') {
        if (isTextFocused()) {
          document.execCommand('redo')
        } else {
          redo()
        }
      } else if (action === 'cut') {
        if (canRunBeatClipboardAction()) {
          cutSelection()
        }
      } else if (action === 'copy') {
        if (canRunBeatClipboardAction()) {
          copySelection()
        }
      } else if (action === 'paste') {
        if (canRunBeatClipboardAction()) {
          pasteClipboard()
        }
      } else if (action === 'select-all') {
        if (isTextFocused()) {
          const el = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null
          el?.select?.()
        } else {
          const { mode: curMode, chordPromptOpen, cellPrompt } = useLibraryStore.getState()
          if (curMode === 'edit' && !chordPromptOpen && cellPrompt === null) {
            selectAllBeats()
          }
        }
      }
    })
    return unsubscribe
  }, [
    createTecho,
    saveActiveTecho,
    chooseLibraryDir,
    undo,
    redo,
    selectAllBeats,
    copySelection,
    cutSelection,
    pasteClipboard
  ])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT'

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void saveActiveTecho()
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        toggleSidebar()
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        toggleJsonDrawer()
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e' && !isInput) {
        e.preventDefault()
        setMode(mode === 'edit' ? 'preview' : 'edit')
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isInput) {
        e.preventDefault()
        if (e.shiftKey) {
          redo()
        } else {
          undo()
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && !isInput) {
        const { mode: curMode, chordPromptOpen, cellPrompt } = useLibraryStore.getState()
        if (
          curMode === 'edit' &&
          !chordPromptOpen &&
          cellPrompt === null &&
          !window.getSelection()?.toString()
        ) {
          e.preventDefault()
          selectAllBeats()
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c' && !isInput) {
        const { mode: curMode, chordPromptOpen, cellPrompt } = useLibraryStore.getState()
        if (
          curMode === 'edit' &&
          !chordPromptOpen &&
          cellPrompt === null &&
          !window.getSelection()?.toString()
        ) {
          e.preventDefault()
          copySelection()
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'x' && !isInput) {
        const { mode: curMode, chordPromptOpen, cellPrompt } = useLibraryStore.getState()
        if (
          curMode === 'edit' &&
          !chordPromptOpen &&
          cellPrompt === null &&
          !window.getSelection()?.toString()
        ) {
          e.preventDefault()
          cutSelection()
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v' && !isInput) {
        const { mode: curMode, chordPromptOpen, cellPrompt } = useLibraryStore.getState()
        if (
          curMode === 'edit' &&
          !chordPromptOpen &&
          cellPrompt === null &&
          !window.getSelection()?.toString()
        ) {
          e.preventDefault()
          pasteClipboard()
        }
      } else if (e.key === ' ' && !e.metaKey && !e.ctrlKey && !e.altKey && !isInput) {
        const activeLick = activeTecho?.licks.find((l) => l.id === activeLickId)
        if (activeTecho && activeLick) {
          e.preventDefault()
          togglePlayback(activeLick, resolveLickSettings(activeTecho, activeLick))
        }
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && !isInput && mode === 'preview') {
        if (e.key === '1') {
          e.preventDefault()
          setScoreDisplayMode('fret')
        } else if (e.key === '2') {
          e.preventDefault()
          setScoreDisplayMode('note')
        } else if (e.key === '3') {
          e.preventDefault()
          setScoreDisplayMode('degree')
        } else if (e.key === '4') {
          e.preventDefault()
          setScoreDisplayMode('chordTone')
        } else if (e.key === 'Escape') {
          e.preventDefault()
          clearPreviewSelection()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    saveActiveTecho,
    toggleSidebar,
    toggleJsonDrawer,
    activeTecho,
    activeLickId,
    togglePlayback,
    mode,
    setMode,
    setScoreDisplayMode,
    clearPreviewSelection,
    selectAllBeats,
    copySelection,
    cutSelection,
    pasteClipboard,
    undo,
    redo
  ])

  return (
    <div className="flex h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TopToolbar />

      {errorMessage && (
        <div className="flex items-center justify-between border-b border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-4 py-1.5 text-xs text-[var(--status-error-text)]">
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={clearError}
            className="rounded p-0.5 hover:bg-black/5"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {sidebarOpen && <Sidebar />}

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {loading ? (
            <div className="flex flex-1 items-center justify-center text-xs text-[var(--text-muted)]">
              正在加载 LickTecho 乐句库...
            </div>
          ) : (
            <>
              <LickWorkspace />
              <FretboardDrawer />
            </>
          )}
        </main>

        <JsonDrawer />
      </div>
    </div>
  )
}
