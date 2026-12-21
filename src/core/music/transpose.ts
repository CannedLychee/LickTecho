import { Note } from 'tonal'
import type { EffectiveLickSettings, Lick } from '@core/schema'
import { parseKeySignature } from './keyAndStaff'
import {
  MAX_FRET,
  findUnisonPositions,
  fretToMidi,
  type FretPosition
} from './pitch'
import { computeAutoFretWindow } from './scales'

export type TransposeStrategy = 'keep-shape' | 'keep-position'

export const STANDARD_MAJOR_ROOTS = [
  'C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'
] as const

export const STANDARD_MINOR_ROOTS = [
  'C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'
] as const

const SHARP_PCS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const
const FLAT_PCS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const

function transposePitchClass(pc: string, semitones: number, preferFlats: boolean): string {
  const normalized = pc[0].toUpperCase() + pc.slice(1)
  const chroma = Note.chroma(normalized)
  if (chroma === undefined) return pc
  const nextChroma = (((chroma + semitones) % 12) + 12) % 12
  return preferFlats ? FLAT_PCS[nextChroma] : SHARP_PCS[nextChroma]
}

/**
 * 按半音数移调调性字符串（如 "A minor" + 3 -> "C minor"）。
 */
export function transposeKeySignature(keyStr: string, semitones: number): string {
  const info = parseKeySignature(keyStr)
  const nextChroma = (((info.tonicChroma + semitones) % 12) + 12) % 12
  const roots = info.mode === 'minor' ? STANDARD_MINOR_ROOTS : STANDARD_MAJOR_ROOTS
  return `${roots[nextChroma]} ${info.mode}`
}

/**
 * 按半音数移调和弦代号（保留七/九/挂留/变化延伸后缀及斜杠低音）。
 */
export function transposeChordSymbol(
  chordSymbol: string,
  semitones: number,
  preferFlats = false
): string {
  const trimmed = chordSymbol.trim()
  if (!trimmed) return chordSymbol

  let body = trimmed
  let slashBass: string | null = null
  const slashMatch = /^(.+?)\/([A-Ga-g][#b]?)$/.exec(trimmed)
  if (slashMatch) {
    body = slashMatch[1]
    slashBass = slashMatch[2]
  }

  const bodyMatch = /^([A-Ga-g][#b]?)(.*)$/.exec(body)
  if (!bodyMatch) return chordSymbol

  const nextRoot = transposePitchClass(bodyMatch[1], semitones, preferFlats)
  const suffix = bodyMatch[2]

  if (slashBass) {
    const nextBass = transposePitchClass(slashBass, semitones, preferFlats)
    return `${nextRoot}${suffix}/${nextBass}`
  }

  return `${nextRoot}${suffix}`
}

function pickBestCandidate(
  targetMidi: number,
  tuning: readonly string[],
  capo: number,
  occupiedStrings: Set<number>,
  scoreFn: (pos: FretPosition) => number
): FretPosition | null {
  const octaveCandidates = [
    targetMidi,
    targetMidi - 12,
    targetMidi + 12,
    targetMidi - 24,
    targetMidi + 24
  ]

  for (const candMidi of octaveCandidates) {
    const positions = findUnisonPositions(candMidi, tuning, capo).filter(
      (p) => !occupiedStrings.has(p.string)
    )
    if (positions.length > 0) {
      positions.sort((a, b) => scoreFn(a) - scoreFn(b))
      return positions[0]
    }
  }

  return null
}

/**
 * 对整条乐句执行一键转调（包含调性、参考音阶、和弦轨道与所有音符指法）。
 * - `keep-shape`：尽量保持原有指型并整体平移品位（自动选择不出界的八度移调量）；
 * - `keep-position`：尽量停留在原把位重心附近自动重排弦品指法。
 */
export function transposeLick(
  lick: Lick,
  effective: EffectiveLickSettings,
  semitones: number,
  strategy: TransposeStrategy = 'keep-shape'
): Lick {
  const next = structuredClone(lick)
  if (semitones === 0) return next

  const newKey = transposeKeySignature(effective.key, semitones)
  const newKeyInfo = parseKeySignature(newKey)
  const preferFlats = newKeyInfo.preferFlats

  if (next.key !== undefined) {
    next.key = newKey
  }
  if (next.scale) {
    next.scale = {
      ...next.scale,
      root: transposePitchClass(next.scale.root, semitones, preferFlats)
    }
  }
  if (next.cells && next.cells.length > 0) {
    next.cells = next.cells.map((cell) => {
      const updated = { ...cell }
      if (updated.key) {
        updated.key = transposeKeySignature(updated.key, semitones)
      }
      if (updated.scale) {
        updated.scale = {
          ...updated.scale,
          root: transposePitchClass(updated.scale.root, semitones, preferFlats)
        }
      }
      return updated
    })
  }

  // 收集原始音符用于计算统一移位或把位重心
  const allNotes: Array<{ fret: number }> = []
  for (const measure of lick.measures) {
    for (const beat of measure.beats) {
      if (beat.rest || !beat.notes) continue
      for (const n of beat.notes) {
        allNotes.push({ fret: n.fret })
      }
    }
  }

  let uniformShift = semitones
  if (strategy === 'keep-shape' && allNotes.length > 0) {
    const minFret = Math.min(...allNotes.map((n) => n.fret))
    const maxFret = Math.max(...allNotes.map((n) => n.fret))

    const normalized = ((semitones % 12) + 12) % 12
    const shiftChoices = Array.from(
      new Set([
        semitones,
        normalized,
        normalized - 12,
        semitones - 12,
        semitones + 12
      ])
    ).sort((a, b) => Math.abs(a) - Math.abs(b))

    const validChoice = shiftChoices.find(
      (d) => minFret + d >= 0 && maxFret + d <= MAX_FRET
    )
    if (validChoice !== undefined) {
      uniformShift = validChoice
    }
  }

  const autoWin = computeAutoFretWindow(allNotes)
  const centerFret = (autoWin.min + autoWin.max) / 2

  for (const measure of next.measures) {
    if (measure.key) {
      measure.key = transposeKeySignature(measure.key, semitones)
    }
    if (measure.scale) {
      measure.scale = {
        ...measure.scale,
        root: transposePitchClass(measure.scale.root, semitones, preferFlats)
      }
    }

    for (const beat of measure.beats) {
      if (beat.chord) {
        beat.chord = transposeChordSymbol(beat.chord, semitones, preferFlats)
      }
      if (beat.rest || !beat.notes || beat.notes.length === 0) continue

      const occupiedStrings = new Set<number>()
      const nextNotes: typeof beat.notes = []

      for (const note of beat.notes) {
        const origMidi = fretToMidi(note.string, note.fret, effective.tuning, effective.capo)

        if (strategy === 'keep-shape') {
          const shiftedFret = note.fret + uniformShift
          if (shiftedFret >= 0 && shiftedFret <= MAX_FRET && !occupiedStrings.has(note.string)) {
            occupiedStrings.add(note.string)
            nextNotes.push({ ...note, fret: shiftedFret })
            continue
          }

          const fallback = pickBestCandidate(
            origMidi + uniformShift,
            effective.tuning,
            effective.capo,
            occupiedStrings,
            (pos) => Math.abs(pos.fret - Math.max(0, Math.min(MAX_FRET, shiftedFret))) + 0.4 * Math.abs(pos.string - note.string)
          )
          if (fallback) {
            occupiedStrings.add(fallback.string)
            nextNotes.push({ ...note, string: fallback.string, fret: fallback.fret })
          }
        } else {
          const targetMidi = origMidi + semitones
          const best = pickBestCandidate(
            targetMidi,
            effective.tuning,
            effective.capo,
            occupiedStrings,
            (pos) => Math.abs(pos.fret - centerFret) + 0.35 * Math.abs(pos.string - note.string)
          )
          if (best) {
            occupiedStrings.add(best.string)
            nextNotes.push({ ...note, string: best.string, fret: best.fret })
          }
        }
      }

      nextNotes.sort((a, b) => a.string - b.string)
      beat.notes = nextNotes
    }
  }

  return next
}
