import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Copy,
  FileMusic,
  FolderOpen,
  Music2,
  Plus,
  Search,
  Trash2
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLibraryStore } from '@renderer/store/useLibraryStore'

export function Sidebar() {
  const {
    libraryDir,
    techos,
    activeFilePath,
    activeTecho,
    activeLickId,
    searchQuery,
    setSearchQuery,
    chooseLibraryDir,
    selectTecho,
    createTecho,
    duplicateTecho,
    deleteTecho,
    selectLick,
    addLick,
    duplicateLick,
    deleteLick,
    reorderLick
  } = useLibraryStore()

  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const q = searchQuery.trim().toLowerCase()

  const allTags = useMemo(() => {
    const counts = new Map<string, number>()
    for (const techo of techos) {
      for (const tag of techo.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1)
      }
    }
    if (activeTecho) {
      for (const lick of activeTecho.licks) {
        for (const tag of lick.tags ?? []) {
          counts.set(tag, (counts.get(tag) ?? 0) + 1)
        }
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag]) => tag)
  }, [techos, activeTecho])

  const filteredTechos = useMemo(() => {
    return techos.filter((techo) => {
      if (selectedTag && !techo.tags.includes(selectedTag)) return false
      if (!q) return true
      return (
        techo.title.toLowerCase().includes(q) ||
        techo.fileName.toLowerCase().includes(q) ||
        techo.tags.some((t) => t.toLowerCase().includes(q))
      )
    })
  }, [techos, q, selectedTag])

  const filteredLicks = useMemo(() => {
    if (!activeTecho) return []
    return activeTecho.licks.filter((lick) => {
      if (
        selectedTag &&
        !(lick.tags ?? []).includes(selectedTag) &&
        !(activeTecho.tags ?? []).includes(selectedTag)
      ) {
        return false
      }
      if (!q) return true
      const hasChordMatch = lick.measures.some((m) =>
        m.beats.some((b) => (b.chord ?? '').toLowerCase().includes(q))
      )
      return (
        lick.title.toLowerCase().includes(q) ||
        (lick.key ?? '').toLowerCase().includes(q) ||
        (lick.tags ?? []).some((t) => t.toLowerCase().includes(q)) ||
        (lick.notes ?? '').toLowerCase().includes(q) ||
        hasChordMatch
      )
    })
  }, [activeTecho, q, selectedTag])

  const shortDir = useMemo(() => {
    if (!libraryDir) return ''
    const parts = libraryDir.split('/').filter(Boolean)
    return parts.length > 2 ? `.../${parts.slice(-2).join('/')}` : libraryDir
  }, [libraryDir])

  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-panel)]">
      {/* Library Folder Bar */}
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2">
        <div className="min-w-0">
          <div className="text-[10px] font-medium tracking-wider text-[var(--text-muted)] uppercase">
            乐句库目录
          </div>
          <div className="truncate text-xs text-[var(--text-secondary)]" title={libraryDir}>
            {shortDir || '加载中...'}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void chooseLibraryDir()}
          title="切换目录（支持 iCloud Drive 同步目录）"
          className="flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
        >
          <FolderOpen className="h-3 w-3 text-[var(--accent-primary)]" />
          <span>切换</span>
        </button>
      </div>

      {/* Search & Tag Filter Pills */}
      <div className="border-b border-[var(--border-subtle)] p-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜 Techo / Lick / 和弦 / 调性..."
            className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pr-2.5 pl-8 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent-primary-border)]"
          />
        </div>

        {allTags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              className={`rounded-full px-2 py-0.5 text-[10px] transition-colors ${
                selectedTag === null
                  ? 'bg-[var(--accent-primary-soft)] font-semibold text-[var(--accent-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              全部
            </button>
            {allTags.slice(0, 8).map((tag) => {
              const active = selectedTag === tag
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(active ? null : tag)}
                  className={`rounded-full px-2 py-0.5 text-[10px] transition-colors ${
                    active
                      ? 'bg-[var(--accent-secondary-soft)] font-semibold text-[var(--accent-secondary)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  #{tag}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* Techos Section */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between px-3 pt-2.5 pb-1.5">
          <span className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            Techo ({filteredTechos.length})
          </span>
          <button
            type="button"
            onClick={() => void createTecho()}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-primary)] transition-colors hover:bg-[var(--accent-primary-soft)]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新建 Techo</span>
          </button>
        </div>

        <div className="max-h-56 overflow-y-auto px-2 pb-2">
          {filteredTechos.length === 0 ? (
            <div className="rounded-md border border-dashed border-[var(--border-strong)] px-3 py-4 text-center text-xs text-[var(--text-muted)]">
              暂无匹配的 Techo 文件
            </div>
          ) : (
            <div className="space-y-1">
              {filteredTechos.map((techo) => {
                const isActive = techo.filePath === activeFilePath
                return (
                  <div
                    key={techo.filePath}
                    className={`group flex items-center justify-between rounded-md px-2.5 py-1.5 transition-colors ${
                      isActive
                        ? 'bg-[var(--accent-primary-soft)] text-[var(--text-primary)] ring-1 ring-[var(--accent-primary-border)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={Boolean(techo.error)}
                      onClick={() => void selectTecho(techo.filePath)}
                      className="flex min-w-0 flex-1 items-start gap-2 text-left disabled:cursor-not-allowed"
                    >
                      {techo.error ? (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-error-text)]" />
                      ) : (
                        <FileMusic
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                            isActive ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
                          }`}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                          {techo.title}
                        </div>
                        <div className="truncate text-[10px] text-[var(--text-muted)]">
                          {techo.error ? (
                            <span className="text-[var(--status-error-text)]">{techo.error}</span>
                          ) : (
                            `${techo.lickCount} 条 Licks · ${techo.fileName}`
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="ml-1 flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                      {!techo.error && (
                        <button
                          type="button"
                          onClick={() => void duplicateTecho(techo.filePath)}
                          title="复制 Techo"
                          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`确定将「${techo.title}」移到废纸篓吗？`)) {
                            void deleteTecho(techo.filePath)
                          }
                        }}
                        title="移到废纸篓"
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--status-error-bg)] hover:text-[var(--status-error-text)]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Licks Section */}
        <div className="flex min-h-0 flex-1 flex-col border-t border-[var(--border-subtle)]">
          <div className="flex items-center justify-between px-3 pt-2.5 pb-1.5">
            <span className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              Licks ({activeTecho ? filteredLicks.length : 0})
            </span>
            {activeTecho && (
              <button
                type="button"
                onClick={addLick}
                className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-secondary)] transition-colors hover:bg-[var(--accent-secondary-soft)]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>添加 Lick</span>
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto px-2 pb-3">
            {!activeTecho ? (
              <div className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
                请先选择或新建一本 Techo
              </div>
            ) : filteredLicks.length === 0 ? (
              <div className="rounded-md border border-dashed border-[var(--border-strong)] px-3 py-6 text-center text-xs text-[var(--text-muted)]">
                当前 Techo 下没有匹配的乐句
              </div>
            ) : (
              <div className="space-y-1">
                {filteredLicks.map((lick, index) => {
                  const isActive = lick.id === activeLickId
                  const realIdx = activeTecho.licks.findIndex((l) => l.id === lick.id)
                  const total = activeTecho.licks.length
                  return (
                    <div
                      key={lick.id}
                      className={`group flex items-center justify-between rounded-md px-2.5 py-2 transition-colors ${
                        isActive
                          ? 'bg-[var(--accent-secondary-soft)] text-[var(--text-primary)] ring-1 ring-[var(--accent-secondary-border)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => selectLick(lick.id)}
                        className="flex min-w-0 flex-1 items-start gap-2 text-left"
                      >
                        <Music2
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                            isActive
                              ? 'text-[var(--accent-secondary)]'
                              : 'text-[var(--text-muted)]'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                            {index + 1}. {lick.title}
                          </div>
                          <div className="truncate text-[10px] text-[var(--text-muted)]">
                            {lick.measures.length} 小节
                            {lick.key ? ` · ${lick.key}` : ''}
                            {lick.bpm ? ` · ${lick.bpm} BPM` : ''}
                          </div>
                        </div>
                      </button>

                      <div className="ml-1 flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                        <button
                          type="button"
                          disabled={realIdx <= 0}
                          onClick={() => reorderLick(lick.id, 'up')}
                          title="上移"
                          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={realIdx >= total - 1}
                          onClick={() => reorderLick(lick.id, 'down')}
                          title="下移"
                          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateLick(lick.id)}
                          title="复制 Lick"
                          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`确定删除乐句「${lick.title}」吗？`)) {
                              deleteLick(lick.id)
                            }
                          }}
                          title="删除 Lick"
                          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--status-error-bg)] hover:text-[var(--status-error-text)]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  )
}
