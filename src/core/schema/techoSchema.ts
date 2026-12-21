import { z } from 'zod'

export const SCHEMA_VERSION = '1.0' as const
export const FILE_TYPE = 'licktecho' as const
export const LEGACY_FILE_TYPE = 'fretlens-tab' as const
export const TECHO_FILE_EXTENSION = '.licktecho.json' as const
export const LEGACY_TECHO_FILE_EXTENSION = '.fretlens.json' as const
export const SUPPORTED_TECHO_EXTENSIONS = [
  TECHO_FILE_EXTENSION,
  LEGACY_TECHO_FILE_EXTENSION
] as const

export function isSupportedTechoFile(fileName: string): boolean {
  return SUPPORTED_TECHO_EXTENSIONS.some((ext) => fileName.endsWith(ext))
}

export function stripTechoExtension(fileName: string): string {
  for (const ext of SUPPORTED_TECHO_EXTENSIONS) {
    if (fileName.endsWith(ext)) {
      return fileName.slice(0, -ext.length)
    }
  }
  return fileName
}

export const STANDARD_TUNING = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'] as const

export const TUNING_PRESETS: ReadonlyArray<{ label: string; tuning: readonly [string, string, string, string, string, string] }> = [
  { label: 'Standard (E A D G B E)', tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'] },
  { label: 'Drop D (D A D G B E)', tuning: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'] },
  { label: 'Eb Standard (Eb Ab Db Gb Bb Eb)', tuning: ['Eb2', 'Ab2', 'Db3', 'Gb3', 'Bb3', 'Eb4'] },
  { label: 'Open G (D G D G B D)', tuning: ['D2', 'G2', 'D3', 'G3', 'B3', 'D4'] },
  { label: 'DADGAD (D A D G A D)', tuning: ['D2', 'A2', 'D3', 'G3', 'A3', 'D4'] }
]

export const NOTE_DURATIONS = ['1', '2', '4', '8', '16', '32'] as const
export const NOTE_TECHS = [
  'hammer-on',
  'pull-off',
  'slide-up',
  'slide-down',
  'bend-half',
  'bend-full',
  'vibrato',
  'mute',
  'palm-mute'
] as const
export const ACCIDENTALS = ['#', 'b', 'n'] as const
export const CELL_COLORS = ['terracotta', 'cobalt', 'emerald', 'amber', 'plum', 'rose'] as const

export const NoteDurationSchema = z.enum(NOTE_DURATIONS)
export const NoteTechSchema = z.enum(NOTE_TECHS)
export const AccidentalSchema = z.enum(ACCIDENTALS)
export const CellColorSchema = z.enum(CELL_COLORS)

export const CellBeatRefSchema = z.object({
  measure: z.number().int().min(0),
  beat: z.number().int().min(0)
})

export const PitchStringSchema = z
  .string()
  .regex(/^[A-G][#b]?[0-8]$/, '音高格式必须为音名+八度，如 E2、Bb3、F#4')

export const TuningSchema = z
  .array(PitchStringSchema)
  .length(6, '调弦配置必须包含从 6 弦到 1 弦的 6 个音高')

export const TimeSignatureSchema = z
  .string()
  .regex(/^([1-9]\d*\/(1|2|4|8|16|32)|free)$/, '拍号格式须为如 4/4、6/8 或 free')

export const NoteSchema = z.object({
  string: z.number().int().min(1).max(6),
  fret: z.number().int().min(0).max(24),
  tie: z.boolean().optional(),
  accidental: AccidentalSchema.optional(),
  tech: z.array(NoteTechSchema).optional()
})

export const BeatSchema = z
  .object({
    duration: NoteDurationSchema,
    dotted: z.boolean().optional(),
    triplet: z.boolean().optional(),
    rest: z.boolean().optional(),
    chord: z.string().trim().min(1).optional(),
    notes: z.array(NoteSchema).optional()
  })
  .superRefine((beat, ctx) => {
    if (beat.rest && beat.notes && beat.notes.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['notes'],
        message: '休止拍 (rest: true) 不能包含音符'
      })
    }

    if (beat.notes && beat.notes.length > 1) {
      const seen = new Set<number>()
      for (let i = 0; i < beat.notes.length; i++) {
        const str = beat.notes[i].string
        if (seen.has(str)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['notes', i, 'string'],
            message: `同一拍内不能在同一弦 (${str} 弦) 上同时存在多个音符`
          })
        }
        seen.add(str)
      }
    }
  })

export const ScaleConfigSchema = z.object({
  root: z.string().trim().min(1),
  name: z.string().trim().min(1),
  showChordTones: z.boolean().optional()
})

export const FretWindowSchema = z
  .discriminatedUnion('mode', [
    z.object({ mode: z.literal('auto') }),
    z.object({ mode: z.literal('full') }),
    z.object({
      mode: z.literal('manual'),
      min: z.number().int().min(0).max(24),
      max: z.number().int().min(0).max(24)
    })
  ])
  .superRefine((val, ctx) => {
    if (val.mode === 'manual' && val.min > val.max) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['min'],
        message: '把位窗口最小值 min 不能大于最大值 max'
      })
    }
  })

export const MeasureSchema = z.object({
  timeSignature: TimeSignatureSchema.optional(),
  key: z.string().trim().min(1).optional(),
  scale: ScaleConfigSchema.optional(),
  beats: z.array(BeatSchema)
})

export const CellSchema = z
  .object({
    id: z.string().trim().min(1),
    label: z.string().trim().min(1),
    color: CellColorSchema,
    start: CellBeatRefSchema,
    end: CellBeatRefSchema,
    key: z.string().trim().min(1).optional(),
    scale: ScaleConfigSchema.optional(),
    notes: z.string().optional()
  })
  .superRefine((cell, ctx) => {
    if (
      cell.start.measure > cell.end.measure ||
      (cell.start.measure === cell.end.measure && cell.start.beat > cell.end.beat)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end'],
        message: 'Cell 结束拍位不能早于起始拍位'
      })
    }
  })

export const LickSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().min(1),
  tags: z.array(z.string().trim().min(1)).optional(),
  notes: z.string().optional(),
  tuning: TuningSchema.optional(),
  capo: z.number().int().min(0).max(12).optional(),
  bpm: z.number().min(20).max(320).optional(),
  timeSignature: TimeSignatureSchema.optional(),
  key: z.string().trim().min(1).optional(),
  scale: ScaleConfigSchema.optional(),
  fretWindow: FretWindowSchema.optional(),
  cells: z.array(CellSchema).optional(),
  measures: z.array(MeasureSchema)
})

export const TechoDefaultsSchema = z.object({
  tuning: TuningSchema,
  capo: z.number().int().min(0).max(12).optional(),
  bpm: z.number().min(20).max(320).optional(),
  timeSignature: TimeSignatureSchema.optional(),
  key: z.string().trim().min(1).optional()
})

export const TechoFileSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  type: z.enum([FILE_TYPE, LEGACY_FILE_TYPE]),
  id: z.string().trim().min(1),
  title: z.string().trim().min(1),
  author: z.string().optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
  notes: z.string().optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  defaults: TechoDefaultsSchema.optional(),
  licks: z.array(LickSchema)
})

export type NoteDuration = z.infer<typeof NoteDurationSchema>
export type NoteTech = z.infer<typeof NoteTechSchema>
export type Accidental = z.infer<typeof AccidentalSchema>
export type CellColor = z.infer<typeof CellColorSchema>
export type CellBeatRef = z.infer<typeof CellBeatRefSchema>
export type LickCell = z.infer<typeof CellSchema>
export type Note = z.infer<typeof NoteSchema>
export type Beat = z.infer<typeof BeatSchema>
export type ScaleConfig = z.infer<typeof ScaleConfigSchema>
export type FretWindow = z.infer<typeof FretWindowSchema>
export type Measure = z.infer<typeof MeasureSchema>
export type Lick = z.infer<typeof LickSchema>
export type TechoDefaults = z.infer<typeof TechoDefaultsSchema>
export type TechoFile = z.infer<typeof TechoFileSchema>
