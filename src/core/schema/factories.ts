import { nanoid } from 'nanoid'
import {
  FILE_TYPE,
  SCHEMA_VERSION,
  STANDARD_TUNING,
  TECHO_FILE_EXTENSION,
  type Beat,
  type Lick,
  type Measure,
  type NoteDuration,
  type TechoFile
} from './techoSchema'

export function createEmptyBeat(duration: NoteDuration = '4'): Beat {
  return {
    duration,
    rest: true
  }
}

export function createEmptyMeasure(timeSignature?: string): Measure {
  const measure: Measure = {
    beats: [
      createEmptyBeat('4'),
      createEmptyBeat('4'),
      createEmptyBeat('4'),
      createEmptyBeat('4')
    ]
  }
  if (timeSignature) {
    measure.timeSignature = timeSignature
  }
  return measure
}

export function createNewLick(partial: Partial<Lick> = {}): Lick {
  return {
    id: partial.id ?? `lick_${nanoid(8)}`,
    title: partial.title ?? '未命名乐句',
    tags: partial.tags,
    notes: partial.notes,
    tuning: partial.tuning ? [...partial.tuning] : [...STANDARD_TUNING],
    capo: partial.capo ?? 0,
    bpm: partial.bpm ?? 100,
    timeSignature: partial.timeSignature ?? '4/4',
    key: partial.key,
    scale: partial.scale,
    fretWindow: partial.fretWindow ?? { mode: 'auto' },
    cells: partial.cells,
    measures: partial.measures ?? [createEmptyMeasure(), createEmptyMeasure()]
  }
}

export function createNewTecho(title = '未命名 Techo'): TechoFile {
  const now = new Date().toISOString()
  return {
    schemaVersion: SCHEMA_VERSION,
    type: FILE_TYPE,
    id: `techo_${nanoid(8)}`,
    title: title.trim() || '未命名 Techo',
    tags: [],
    createdAt: now,
    updatedAt: now,
    licks: [
      createNewLick({
        title: 'Lick 1'
      })
    ]
  }
}

/**
 * 首次启动时的默认示例 Techo，包含两条示范乐句（布鲁斯推弦解决 + II-V-I 爵士乐句）。
 */
export function createSampleTecho(): TechoFile {
  const now = new Date().toISOString()
  return {
    schemaVersion: SCHEMA_VERSION,
    type: FILE_TYPE,
    id: 'techo_blues_basics',
    title: 'A 小调布鲁斯与 II-V-I 示范集',
    author: 'LickTecho',
    tags: ['blues', 'pentatonic', 'ii-v-i'],
    notes: '示例手账：包含 5 品把位布鲁斯乐句与一段 Dm7 → G7 → Cmaj7 解决乐句。',
    createdAt: now,
    updatedAt: now,
    defaults: {
      tuning: [...STANDARD_TUNING],
      capo: 0,
      bpm: 96,
      timeSignature: '4/4',
      key: 'A minor'
    },
    licks: [
      {
        id: 'lick_01',
        title: '经典五品把位推弦解决',
        tags: ['turnaround', 'bend'],
        notes: '第 1 小节 3 弦 7 品全音推弦，第 2 小节落到 Am7 根音与 D9 色彩音。',
        bpm: 92,
        key: 'A minor',
        scale: {
          root: 'A',
          name: 'minor pentatonic'
        },
        fretWindow: { mode: 'auto' },
        cells: [
          {
            id: 'cell_ii',
            label: 'Dm7 上行',
            color: 'terracotta',
            start: { measure: 0, beat: 0 },
            end: { measure: 0, beat: 3 }
          },
          {
            id: 'cell_v',
            label: 'G7 下行解决',
            color: 'cobalt',
            start: { measure: 0, beat: 4 },
            end: { measure: 1, beat: 0 }
          },
          {
            id: 'cell_i',
            label: 'Cmaj7 落点',
            color: 'emerald',
            start: { measure: 1, beat: 0 },
            end: { measure: 1, beat: 0 }
          }
        ],
        measures: [
          {
            timeSignature: '4/4',
            beats: [
              {
                duration: '8',
                chord: 'Am7',
                notes: [{ string: 3, fret: 5 }]
              },
              {
                duration: '8',
                notes: [{ string: 3, fret: 7, tech: ['bend-full'] }]
              },
              {
                duration: '8',
                triplet: true,
                notes: [{ string: 2, fret: 5 }]
              },
              {
                duration: '8',
                triplet: true,
                notes: [{ string: 2, fret: 8, tech: ['pull-off'] }]
              },
              {
                duration: '8',
                triplet: true,
                notes: [{ string: 2, fret: 5 }]
              },
              {
                duration: '4',
                notes: [{ string: 3, fret: 7, tech: ['vibrato'] }]
              },
              {
                duration: '4',
                rest: true
              }
            ]
          },
          {
            beats: [
              {
                duration: '2',
                chord: 'D9',
                notes: [
                  { string: 4, fret: 7, tech: ['vibrato'] },
                  { string: 3, fret: 5 }
                ]
              },
              {
                duration: '2',
                rest: true
              }
            ]
          }
        ]
      },
      {
        id: 'lick_02',
        title: 'II-V-I 导向音连接示例',
        tags: ['jazz', 'guide-tones'],
        notes: '观察 F 音在 Dm7 (b3)、G7 (b7) 与 Cmaj7 (11/解决到 E) 中的角色变化。',
        bpm: 108,
        key: 'C major',
        scale: {
          root: 'C',
          name: 'major'
        },
        fretWindow: { mode: 'auto' },
        cells: [
          {
            id: 'cell_ii',
            label: 'Dm7 上行',
            color: 'terracotta',
            start: { measure: 0, beat: 0 },
            end: { measure: 0, beat: 3 }
          },
          {
            id: 'cell_v',
            label: 'G7 下行解决',
            color: 'cobalt',
            start: { measure: 0, beat: 4 },
            end: { measure: 1, beat: 0 }
          },
          {
            id: 'cell_i',
            label: 'Cmaj7 落点',
            color: 'emerald',
            start: { measure: 1, beat: 0 },
            end: { measure: 1, beat: 0 }
          }
        ],
        measures: [
          {
            beats: [
              {
                duration: '8',
                chord: 'Dm7',
                notes: [{ string: 4, fret: 3 }]
              },
              {
                duration: '8',
                notes: [{ string: 3, fret: 2 }]
              },
              {
                duration: '8',
                notes: [{ string: 3, fret: 5 }]
              },
              {
                duration: '8',
                notes: [{ string: 2, fret: 5 }]
              },
              {
                duration: '8',
                chord: 'G7',
                notes: [{ string: 2, fret: 6 }]
              },
              {
                duration: '8',
                notes: [{ string: 2, fret: 3 }]
              },
              {
                duration: '8',
                notes: [{ string: 3, fret: 4 }]
              },
              {
                duration: '8',
                notes: [{ string: 3, fret: 5 }]
              }
            ]
          },
          {
            beats: [
              {
                duration: '2',
                chord: 'Cmaj7',
                notes: [{ string: 2, fret: 5, tech: ['vibrato'] }]
              },
              {
                duration: '2',
                rest: true
              }
            ]
          }
        ]
      }
    ]
  }
}

/**
 * 将 Techo 标题转为安全可读的本地文件名（保留中文与字母数字）。
 */
export function slugifyFilename(title: string, fallbackId: string): string {
  const cleaned = title
    .trim()
    .toLowerCase()
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')

  const stem = cleaned.length > 0 ? cleaned.slice(0, 64) : fallbackId
  return stem.endsWith(TECHO_FILE_EXTENSION) ? stem : `${stem}${TECHO_FILE_EXTENSION}`
}
