import {
  FILE_TYPE,
  STANDARD_TUNING,
  TechoFileSchema,
  type Beat,
  type Lick,
  type LickCell,
  type Measure,
  type Note,
  type ScaleConfig,
  type TechoDefaults,
  type TechoFile
} from './techoSchema'

function cleanNote(note: Note): Note {
  const cleaned: Note = {
    string: note.string,
    fret: note.fret
  }
  if (note.tie === true) cleaned.tie = true
  if (note.accidental) cleaned.accidental = note.accidental
  if (note.tech && note.tech.length > 0) cleaned.tech = [...note.tech]
  return cleaned
}

function cleanBeat(beat: Beat): Beat {
  const cleaned: Beat = {
    duration: beat.duration
  }
  if (beat.dotted === true) cleaned.dotted = true
  if (beat.triplet === true) cleaned.triplet = true
  if (beat.rest === true) cleaned.rest = true
  if (beat.chord && beat.chord.trim().length > 0) cleaned.chord = beat.chord.trim()
  if (!beat.rest && beat.notes && beat.notes.length > 0) {
    cleaned.notes = beat.notes.map(cleanNote)
  }
  return cleaned
}

function cleanScale(scale: ScaleConfig): ScaleConfig {
  const cleaned: ScaleConfig = {
    root: scale.root.trim(),
    name: scale.name.trim()
  }
  if (scale.showChordTones === true) cleaned.showChordTones = true
  return cleaned
}

function cleanMeasure(measure: Measure): Measure {
  const cleaned: Measure = {
    beats: measure.beats.map(cleanBeat)
  }
  if (measure.timeSignature) cleaned.timeSignature = measure.timeSignature
  if (measure.key && measure.key.trim().length > 0) cleaned.key = measure.key.trim()
  if (measure.scale) cleaned.scale = cleanScale(measure.scale)
  return cleaned
}

function cleanCell(cell: LickCell): LickCell {
  const cleaned: LickCell = {
    id: cell.id.trim(),
    label: cell.label.trim(),
    color: cell.color,
    start: { measure: cell.start.measure, beat: cell.start.beat },
    end: { measure: cell.end.measure, beat: cell.end.beat }
  }
  if (cell.key && cell.key.trim().length > 0) cleaned.key = cell.key.trim()
  if (cell.scale) cleaned.scale = cleanScale(cell.scale)
  if (cell.notes && cell.notes.trim().length > 0) cleaned.notes = cell.notes
  return cleaned
}

function cleanLick(lick: Lick): Lick {
  const cleaned: Lick = {
    id: lick.id.trim(),
    title: lick.title.trim(),
    measures: lick.measures.map(cleanMeasure)
  }
  if (lick.tags && lick.tags.length > 0) {
    cleaned.tags = lick.tags.map((t) => t.trim()).filter(Boolean)
    if (cleaned.tags.length === 0) delete cleaned.tags
  }
  if (lick.notes && lick.notes.trim().length > 0) cleaned.notes = lick.notes
  if (lick.tuning) cleaned.tuning = [...lick.tuning]
  if (lick.capo !== undefined) cleaned.capo = lick.capo
  if (lick.bpm !== undefined) cleaned.bpm = lick.bpm
  if (lick.timeSignature) cleaned.timeSignature = lick.timeSignature
  if (lick.key && lick.key.trim().length > 0) cleaned.key = lick.key.trim()
  if (lick.scale) cleaned.scale = cleanScale(lick.scale)
  if (lick.fretWindow) cleaned.fretWindow = { ...lick.fretWindow }
  if (lick.cells && lick.cells.length > 0) cleaned.cells = lick.cells.map(cleanCell)
  return cleaned
}

function cleanDefaults(defaults: TechoDefaults): TechoDefaults {
  const cleaned: TechoDefaults = {
    tuning: [...defaults.tuning]
  }
  if (defaults.capo !== undefined) cleaned.capo = defaults.capo
  if (defaults.bpm !== undefined) cleaned.bpm = defaults.bpm
  if (defaults.timeSignature) cleaned.timeSignature = defaults.timeSignature
  if (defaults.key && defaults.key.trim().length > 0) cleaned.key = defaults.key.trim()
  return cleaned
}

/**
 * 去除空字符串、空数组和 false 默认布尔值，保持落盘 JSON 清爽可读。
 */
export function cleanTechoFile(techo: TechoFile): TechoFile {
  const cleaned: TechoFile = {
    schemaVersion: techo.schemaVersion,
    type: FILE_TYPE,
    id: techo.id.trim(),
    title: techo.title.trim(),
    createdAt: techo.createdAt,
    updatedAt: techo.updatedAt,
    licks: techo.licks.map(cleanLick)
  }

  if (techo.defaults) cleaned.defaults = cleanDefaults(techo.defaults)

  if (techo.author && techo.author.trim().length > 0) cleaned.author = techo.author.trim()
  if (techo.tags && techo.tags.length > 0) {
    cleaned.tags = techo.tags.map((t) => t.trim()).filter(Boolean)
    if (cleaned.tags.length === 0) delete cleaned.tags
  }
  if (techo.notes && techo.notes.trim().length > 0) cleaned.notes = techo.notes

  return cleaned
}

/**
 * 校验并序列化 TechoFile 为格式化的 JSON 字符串。
 */
export function serializeTechoFile(techo: TechoFile): string {
  const cleaned = cleanTechoFile(techo)
  const validated = TechoFileSchema.parse(cleaned)
  return JSON.stringify(validated, null, 2) + '\n'
}

/**
 * 解析并严格校验 JSON 字符串为 TechoFile（兼容新版 licktecho 与旧版 fretlens-tab）。
 */
export function parseTechoFile(raw: string): TechoFile {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    throw new Error(`JSON 解析失败: ${message}`)
  }

  const result = TechoFileSchema.safeParse(parsed)
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
      .join('; ')
    throw new Error(`Techo 文件结构校验失败: ${details}`)
  }

  return result.data
}

export interface EffectiveLickSettings {
  tuning: string[]
  capo: number
  bpm: number
  timeSignature: string
  key: string
}

/**
 * 合并 Techo 历史默认配置与单条 Lick 的演奏配置。
 */
export function resolveLickSettings(techo: TechoFile, lick: Lick): EffectiveLickSettings {
  return {
    tuning: lick.tuning ?? techo.defaults?.tuning ?? [...STANDARD_TUNING],
    capo: lick.capo ?? techo.defaults?.capo ?? 0,
    bpm: lick.bpm ?? techo.defaults?.bpm ?? 100,
    timeSignature: lick.timeSignature ?? techo.defaults?.timeSignature ?? '4/4',
    key: lick.key ?? techo.defaults?.key ?? 'C major'
  }
}
