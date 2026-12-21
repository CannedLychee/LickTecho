import { nanoid } from 'nanoid'
import {
  CELL_COLORS,
  type CellBeatRef,
  type CellColor,
  type Lick,
  type LickCell,
  type ScaleConfig
} from '@core/schema'

export interface CellPaletteEntry {
  id: CellColor
  name: string
  stroke: string
  softBg: string
  border: string
}

export const CELL_COLOR_PALETTE: Record<CellColor, CellPaletteEntry> = {
  terracotta: {
    id: 'terracotta',
    name: '赤陶橙',
    stroke: '#C85A32',
    softBg: 'rgba(200, 90, 50, 0.14)',
    border: 'rgba(200, 90, 50, 0.35)'
  },
  cobalt: {
    id: 'cobalt',
    name: '钴蓝',
    stroke: '#2B6CB0',
    softBg: 'rgba(43, 108, 176, 0.14)',
    border: 'rgba(43, 108, 176, 0.35)'
  },
  emerald: {
    id: 'emerald',
    name: '翠绿',
    stroke: '#2E8B57',
    softBg: 'rgba(46, 139, 87, 0.14)',
    border: 'rgba(46, 139, 87, 0.35)'
  },
  amber: {
    id: 'amber',
    name: '琥珀金',
    stroke: '#C78A1A',
    softBg: 'rgba(199, 138, 26, 0.14)',
    border: 'rgba(199, 138, 26, 0.35)'
  },
  plum: {
    id: 'plum',
    name: '梅紫',
    stroke: '#8B4BA8',
    softBg: 'rgba(139, 75, 168, 0.14)',
    border: 'rgba(139, 75, 168, 0.35)'
  },
  rose: {
    id: 'rose',
    name: '胭脂红',
    stroke: '#C44569',
    softBg: 'rgba(196, 69, 105, 0.14)',
    border: 'rgba(196, 69, 105, 0.35)'
  }
}

export function compareCellBeatRef(a: CellBeatRef, b: CellBeatRef): number {
  if (a.measure !== b.measure) {
    return a.measure - b.measure
  }
  return a.beat - b.beat
}

function normalizeCellRefPair(
  start: CellBeatRef,
  end: CellBeatRef
): { start: CellBeatRef; end: CellBeatRef } {
  const cleanStart: CellBeatRef = { measure: start.measure, beat: start.beat }
  const cleanEnd: CellBeatRef = { measure: end.measure, beat: end.beat }
  return compareCellBeatRef(cleanStart, cleanEnd) <= 0
    ? { start: cleanStart, end: cleanEnd }
    : { start: cleanEnd, end: cleanStart }
}

function clampCellBeatRef(lick: Lick, ref: CellBeatRef): CellBeatRef {
  const maxMeasure = Math.max(0, lick.measures.length - 1)
  const measure = Math.max(0, Math.min(ref.measure, maxMeasure))
  const beatsLen = lick.measures[measure]?.beats.length ?? 0
  const maxBeat = Math.max(0, beatsLen - 1)
  const beat = Math.max(0, Math.min(ref.beat, maxBeat))
  return { measure, beat }
}

export function isBeatInCell(
  cell: Pick<LickCell, 'start' | 'end'>,
  measureIndex: number,
  beatIndex: number
): boolean {
  const target: CellBeatRef = { measure: measureIndex, beat: beatIndex }
  return compareCellBeatRef(target, cell.start) >= 0 && compareCellBeatRef(target, cell.end) <= 0
}

export function getCellBeatSpanCount(lick: Lick, cell: Pick<LickCell, 'start' | 'end'>): number {
  if (lick.measures.length === 0) return 0
  const { start, end } = normalizeCellRefPair(cell.start, cell.end)
  let count = 0
  const maxM = Math.min(end.measure, lick.measures.length - 1)
  for (let m = Math.max(0, start.measure); m <= maxM; m++) {
    const beats = lick.measures[m]?.beats ?? []
    const from = m === start.measure ? Math.max(0, start.beat) : 0
    const to = m === end.measure ? Math.min(end.beat, beats.length - 1) : beats.length - 1
    if (to >= from) {
      count += to - from + 1
    }
  }
  return count
}

export function findCellsContainingBeat(
  lick: Lick,
  measureIndex: number,
  beatIndex: number
): LickCell[] {
  if (!lick.cells || lick.cells.length === 0) return []
  return lick.cells.filter((cell) => isBeatInCell(cell, measureIndex, beatIndex))
}

export function pickDefaultCellForBeat(
  lick: Lick,
  measureIndex: number,
  beatIndex: number,
  currentActiveId?: string | null
): LickCell | null {
  const matches = findCellsContainingBeat(lick, measureIndex, beatIndex)
  if (matches.length === 0) return null

  if (currentActiveId) {
    const keepCurrent = matches.find((c) => c.id === currentActiveId)
    if (keepCurrent) return keepCurrent
  }

  let best = matches[0]
  let bestSpan = getCellBeatSpanCount(lick, best)
  for (let i = 1; i < matches.length; i++) {
    const candidate = matches[i]
    const span = getCellBeatSpanCount(lick, candidate)
    if (span < bestSpan) {
      best = candidate
      bestSpan = span
    }
  }
  return best
}

function resolvePlaybackMatch(
  lick: Lick,
  matches: readonly LickCell[],
  measureIndex: number,
  beatIndex: number
): LickCell | null {
  if (matches.length === 0) return null
  const startingHere = matches.filter(
    (c) => c.start.measure === measureIndex && c.start.beat === beatIndex
  )
  const pool = startingHere.length > 0 ? startingHere : matches
  let best = pool[0]
  let bestSpan = getCellBeatSpanCount(lick, best)

  for (let i = 1; i < pool.length; i++) {
    const candidate = pool[i]
    const span = getCellBeatSpanCount(lick, candidate)
    if (
      span < bestSpan ||
      (span === bestSpan && compareCellBeatRef(candidate.start, best.start) > 0)
    ) {
      best = candidate
      bestSpan = span
    }
  }
  return best
}

/**
 * 在试听播放时根据当前拍位选择最贴合的 Cell：
 * - 若有 Cell 恰好在当前拍起头（含枢纽音交接），优先切换到新开始的 Cell；
 * - 若落在嵌套 Cell 内，取跨度最窄者；
 * - 若当前拍为空休止拍，则延续上一发声拍所属 Cell，避免尾音休止时闪烁回整句视角。
 */
export function pickPlaybackCellForBeat(
  lick: Lick,
  measureIndex: number,
  beatIndex: number
): LickCell | null {
  if (!lick.cells || lick.cells.length === 0) return null

  const directMatches = findCellsContainingBeat(lick, measureIndex, beatIndex)
  if (directMatches.length > 0) {
    return resolvePlaybackMatch(lick, directMatches, measureIndex, beatIndex)
  }

  const curBeat = lick.measures[measureIndex]?.beats[beatIndex]
  const hasPlayedNotes = Boolean(curBeat && !curBeat.rest && curBeat.notes && curBeat.notes.length > 0)
  if (hasPlayedNotes) {
    return null
  }

  for (let m = measureIndex; m >= 0; m--) {
    const beats = lick.measures[m]?.beats ?? []
    const from = m === measureIndex ? beatIndex - 1 : beats.length - 1
    for (let b = from; b >= 0; b--) {
      const candidate = beats[b]
      if (candidate && !candidate.rest && candidate.notes && candidate.notes.length > 0) {
        const prevMatches = findCellsContainingBeat(lick, m, b)
        return resolvePlaybackMatch(lick, prevMatches, m, b)
      }
    }
  }

  return null
}

export function pickNextCellColor(existingCells?: readonly LickCell[]): CellColor {
  if (!existingCells || existingCells.length === 0) {
    return CELL_COLORS[0]
  }
  const lastColor = existingCells[existingCells.length - 1].color
  const nextCandidate = CELL_COLORS[existingCells.length % CELL_COLORS.length]
  if (nextCandidate !== lastColor) {
    return nextCandidate
  }
  const lastIdx = CELL_COLORS.indexOf(lastColor)
  return CELL_COLORS[(lastIdx + 1) % CELL_COLORS.length]
}

/**
 * 为可能存在首尾重合（Pivot Note）或嵌套关系的 Cell 分配互不遮挡的水平轨道行号 (lane)。
 */
export function assignCellLanes(cells: readonly LickCell[]): Map<string, number> {
  const lanes = new Map<string, number>()
  if (cells.length === 0) return lanes

  const ordered = [...cells].sort((a, b) => {
    const startDiff = compareCellBeatRef(a.start, b.start)
    if (startDiff !== 0) return startDiff
    // 起点相同时，跨度较长的先占上方轨道，短的贴近或排在下层更整齐
    return compareCellBeatRef(b.end, a.end)
  })

  const laneItems: LickCell[][] = []

  for (const cell of ordered) {
    let assignedLane = -1
    for (let laneIdx = 0; laneIdx < laneItems.length; laneIdx++) {
      const conflicts = laneItems[laneIdx].some(
        (existing) =>
          compareCellBeatRef(cell.start, existing.end) <= 0 &&
          compareCellBeatRef(existing.start, cell.end) <= 0
      )
      if (!conflicts) {
        assignedLane = laneIdx
        laneItems[laneIdx].push(cell)
        break
      }
    }
    if (assignedLane === -1) {
      assignedLane = laneItems.length
      laneItems.push([cell])
    }
    lanes.set(cell.id, assignedLane)
  }

  return lanes
}

export function addLickCell(
  lick: Lick,
  input: {
    id?: string
    label: string
    color: CellColor
    start: CellBeatRef
    end: CellBeatRef
    key?: string
    scale?: ScaleConfig
    notes?: string
  }
): { lick: Lick; cell: LickCell } {
  const next = structuredClone(lick)
  const { start, end } = normalizeCellRefPair(
    clampCellBeatRef(next, input.start),
    clampCellBeatRef(next, input.end)
  )

  const cell: LickCell = {
    id: input.id?.trim() || `cell_${nanoid(6)}`,
    label: input.label.trim() || 'Cell',
    color: input.color,
    start,
    end
  }
  if (input.key && input.key.trim().length > 0) {
    cell.key = input.key.trim()
  }
  if (input.scale?.root?.trim() && input.scale?.name?.trim()) {
    cell.scale = {
      root: input.scale.root.trim(),
      name: input.scale.name.trim()
    }
  }
  if (input.notes && input.notes.trim().length > 0) {
    cell.notes = input.notes.trim()
  }

  next.cells = next.cells ? [...next.cells, cell] : [cell]
  return { lick: next, cell }
}

export function updateLickCell(
  lick: Lick,
  cellId: string,
  patch: Partial<Pick<LickCell, 'label' | 'color' | 'start' | 'end' | 'key' | 'scale' | 'notes'>>
): Lick {
  const next = structuredClone(lick)
  if (!next.cells || next.cells.length === 0) return next

  next.cells = next.cells.map((cell) => {
    if (cell.id !== cellId) return cell
    const rawStart = patch.start ?? cell.start
    const rawEnd = patch.end ?? cell.end
    const { start, end } = normalizeCellRefPair(
      clampCellBeatRef(next, rawStart),
      clampCellBeatRef(next, rawEnd)
    )

    const updated: LickCell = {
      id: cell.id,
      label: patch.label !== undefined ? patch.label.trim() || cell.label : cell.label,
      color: patch.color ?? cell.color,
      start,
      end
    }

    if ('key' in patch) {
      if (patch.key && patch.key.trim().length > 0) {
        updated.key = patch.key.trim()
      }
    } else if (cell.key) {
      updated.key = cell.key
    }

    if ('scale' in patch) {
      if (patch.scale?.root?.trim() && patch.scale?.name?.trim()) {
        updated.scale = {
          root: patch.scale.root.trim(),
          name: patch.scale.name.trim()
        }
      }
    } else if (cell.scale) {
      updated.scale = { ...cell.scale }
    }

    if ('notes' in patch) {
      if (patch.notes && patch.notes.trim().length > 0) {
        updated.notes = patch.notes.trim()
      }
    } else if (cell.notes) {
      updated.notes = cell.notes
    }

    return updated
  })

  return next
}

/**
 * 解析指定拍位生效的调性：优先取指定 Cell（或包含该拍位的首个已设定调性的 Cell），否则回退到乐句兜底调性。
 */
export function resolveBeatKey(
  lick: Lick,
  measureIndex: number,
  beatIndex: number,
  fallbackKey: string,
  preferredCellId?: string | null
): string {
  const matches = findCellsContainingBeat(lick, measureIndex, beatIndex)
  if (matches.length === 0) return fallbackKey

  if (preferredCellId) {
    const preferred = matches.find((c) => c.id === preferredCellId)
    if (preferred?.key?.trim()) {
      return preferred.key.trim()
    }
  }

  for (const cell of matches) {
    if (cell.key?.trim()) {
      return cell.key.trim()
    }
  }

  return fallbackKey
}

export function deleteLickCell(lick: Lick, cellId: string): Lick {
  const next = structuredClone(lick)
  if (!next.cells) return next

  const remaining = next.cells.filter((c) => c.id !== cellId)
  if (remaining.length > 0) {
    next.cells = remaining
  } else {
    delete next.cells
  }
  return next
}

export function sanitizeLickCells(lick: Lick): Lick {
  const next = structuredClone(lick)
  if (!next.cells || next.cells.length === 0) return next

  if (next.measures.length === 0) {
    delete next.cells
    return next
  }

  next.cells = next.cells.map((cell) => {
    const { start, end } = normalizeCellRefPair(
      clampCellBeatRef(next, cell.start),
      clampCellBeatRef(next, cell.end)
    )
    return {
      ...cell,
      start,
      end
    }
  })
  return next
}
