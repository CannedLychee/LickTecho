import { Plus } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { resolveLickSettings } from '@core/schema'
import {
  ScoreCanvas,
  type ScoreCanvasHandle
} from '@renderer/components/notation/ScoreCanvas'
import { WorkspaceHeader } from '@renderer/components/workspace/WorkspaceHeader'
import { useLibraryStore } from '@renderer/store/useLibraryStore'
import { usePlaybackStore } from '@renderer/store/usePlaybackStore'

export function LickWorkspace() {
  const { activeTecho, activeLickId, addLick } = useLibraryStore()

  const scoreCanvasRef = useRef<ScoreCanvasHandle>(null)
  const { stopPlayback } = usePlaybackStore()

  useEffect(() => {
    stopPlayback()
  }, [activeLickId, stopPlayback])

  if (!activeTecho) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-[var(--text-muted)]">
        <p className="text-sm">左侧选择一本 Techo，或新建一本 Techo 开始记录乐句</p>
      </div>
    )
  }

  const lick = activeTecho.licks.find((l) => l.id === activeLickId) ?? null
  if (!lick) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <WorkspaceHeader
          lick={null}
          effective={null}
          onReturnFocus={() => scoreCanvasRef.current?.focus()}
        />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-[var(--text-secondary)]">
          <p className="text-sm">当前 Techo 下还没有乐句</p>
          <button
            type="button"
            onClick={addLick}
            className="flex items-center gap-1.5 rounded-md bg-[var(--accent-secondary-soft)] px-3 py-1.5 text-xs font-medium text-[var(--accent-secondary)] ring-1 ring-[var(--accent-secondary-border)] hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>添加第一条 Lick</span>
          </button>
        </div>
      </div>
    )
  }

  const effective = resolveLickSettings(activeTecho, lick)

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <WorkspaceHeader
        lick={lick}
        effective={effective}
        onReturnFocus={() => scoreCanvasRef.current?.focus()}
      />

      <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--bg-canvas)] px-4 py-3">
        <ScoreCanvas ref={scoreCanvasRef} lick={lick} effective={effective} />
      </div>
    </div>
  )
}
