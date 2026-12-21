import {
  Code2,
  Eye,
  FolderSearch,
  Guitar,
  PanelBottom,
  PanelLeft,
  Pencil,
  Save
} from 'lucide-react'
import { ThemePicker } from '@renderer/components/toolbar/ThemePicker'
import {
  useLibraryStore,
  type AppMode,
  type ScoreView
} from '@renderer/store/useLibraryStore'

const VIEW_OPTIONS: ReadonlyArray<{ value: ScoreView; label: string }> = [
  { value: 'tablature', label: '六线谱' },
  { value: 'staff', label: '五线谱' },
  { value: 'both', label: '双谱' }
]

export function TopToolbar() {
  const {
    activeTecho,
    activeFilePath,
    saveStatus,
    mode,
    scoreView,
    sidebarOpen,
    fretboardOpen,
    jsonDrawerOpen,
    setMode,
    setScoreView,
    toggleSidebar,
    toggleFretboard,
    toggleJsonDrawer,
    saveActiveTecho,
    revealActiveTecho
  } = useLibraryStore()

  const statusBadge = (() => {
    switch (saveStatus) {
      case 'saving':
        return {
          text: '保存中...',
          cls: 'text-[var(--accent-secondary)] border-[var(--accent-secondary-border)] bg-[var(--accent-secondary-soft)]'
        }
      case 'dirty':
        return {
          text: '未保存',
          cls: 'text-[var(--status-dirty-text)] border-[var(--status-dirty-border)] bg-[var(--status-dirty-bg)]'
        }
      case 'error':
        return {
          text: '保存失败',
          cls: 'text-[var(--status-error-text)] border-[var(--status-error-border)] bg-[var(--status-error-bg)]'
        }
      default:
        return {
          text: '已保存',
          cls: 'text-[var(--status-saved-text)] border-[var(--status-saved-border)] bg-[var(--status-saved-bg)]'
        }
    }
  })()

  return (
    <header className="drag-region flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-toolbar)] pl-20 pr-3 select-none">
      {/* Left: Brand + Sidebar Toggle */}
      <div className="no-drag flex items-center gap-2">
        <button
          type="button"
          onClick={toggleSidebar}
          title="切换左侧导航栏 (Cmd+B)"
          className={`flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
            sidebarOpen
              ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-1.5 px-1.5 text-xs font-semibold tracking-wide text-[var(--text-primary)]">
          <Guitar className="h-4 w-4 text-[var(--accent-primary)]" />
          <span>LickTecho</span>
        </div>
      </div>

      {/* Center: Mode, Score View, Display Mode */}
      <div className="no-drag flex items-center gap-2">
        {/* Edit / Preview */}
        <div className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5 text-xs">
          {(
            [
              { value: 'edit', label: '编辑', icon: Pencil },
              { value: 'preview', label: '预览', icon: Eye }
            ] as ReadonlyArray<{ value: AppMode; label: string; icon: typeof Pencil }>
          ).map((item) => {
            const Icon = item.icon
            const active = mode === item.value
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setMode(item.value)}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors ${
                  active
                    ? item.value === 'edit'
                      ? 'bg-[var(--bg-surface)] font-medium text-[var(--accent-primary)] shadow-2xs'
                      : 'bg-[var(--bg-surface)] font-medium text-[var(--accent-secondary)] shadow-2xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            )
          })}
        </div>

        {/* Tablature / Staff / Both */}
        <div className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5 text-xs">
          {VIEW_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setScoreView(opt.value)}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                scoreView === opt.value
                  ? 'bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] shadow-2xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Right: Save Status + Theme + JSON + Finder + Fretboard */}
      <div className="no-drag flex items-center gap-1.5">
        {activeTecho && (
          <>
            <button
              type="button"
              onClick={() => void saveActiveTecho()}
              title="立即保存 (Cmd+S)"
              className={`flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] transition-colors ${statusBadge.cls}`}
            >
              <Save className="h-3 w-3" />
              <span>{statusBadge.text}</span>
            </button>

            <button
              type="button"
              onClick={toggleJsonDrawer}
              title="查看实时 JSON 结构 (Cmd+J)"
              className={`flex h-7 items-center gap-1 rounded-md border px-2 text-xs transition-colors ${
                jsonDrawerOpen
                  ? 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>JSON</span>
            </button>

            {activeFilePath && (
              <button
                type="button"
                onClick={() => void revealActiveTecho()}
                title="在 Finder 中显示文件"
                className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <FolderSearch className="h-3.5 w-3.5" />
              </button>
            )}
          </>
        )}

        <ThemePicker />

        <button
          type="button"
          onClick={toggleFretboard}
          title="切换底部指板抽屉"
          className={`flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
            fretboardOpen
              ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <PanelBottom className="h-4 w-4" />
        </button>
      </div>
    </header>
  )
}
