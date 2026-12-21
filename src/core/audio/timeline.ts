import { Chord, Note } from 'tonal'
import { expandActiveChords, fretToMidi, type MeasureRange } from '@core/music'
import { beatQuarterLength, parseTimeSignature } from '@core/notation'
import type { EffectiveLickSettings, Lick, NoteTech } from '@core/schema'

export interface PlaybackChordEvent {
  measureIndex: number
  beatIndex: number
  chordSymbol: string
  midis: number[]
  startSec: number
  durationSec: number
  isChordChange: boolean
}

export interface PlaybackNoteEvent {
  measureIndex: number
  beatIndex: number
  string: number
  fret: number
  midi: number
  startSec: number
  durationSec: number
  tech?: NoteTech[]
  isMuted: boolean
}

export interface PlaybackBeatCursor {
  measureIndex: number
  beatIndex: number
  startSec: number
  endSec: number
  positions: Array<{ string: number; fret: number; midi: number }>
}

export interface MetronomeTick {
  timeSec: number
  isDownbeat: boolean
  isCountIn: boolean
  beatNumber: number
}

export interface PlaybackTimeline {
  effectiveBpm: number
  countInSec: number
  contentStartSec: number
  contentEndSec: number
  loopDurationSec: number
  notes: PlaybackNoteEvent[]
  chords: PlaybackChordEvent[]
  beatCursors: PlaybackBeatCursor[]
  countInTicks: MetronomeTick[]
  loopTicks: MetronomeTick[]
}

/**
 * 为伴奏音轨生成温暖、符合吉他音区（E2–G4）的和弦 Voicing MIDI 列表。
 */
export function buildChordVoicingMidi(chordSymbol: string): number[] {
  const trimmed = chordSymbol.trim()
  if (!trimmed) return []

  let parsed = Chord.get(trimmed)
  if ((parsed.empty || parsed.notes.length === 0) && /alt$/i.test(trimmed)) {
    const normalized = /7alt$/i.test(trimmed)
      ? trimmed.replace(/alt$/i, 'b9#5')
      : trimmed.replace(/alt$/i, '7b9#5')
    parsed = Chord.get(normalized)
  }

  if (parsed.empty || parsed.notes.length === 0) return []

  const bassPc = parsed.bass || parsed.tonic || parsed.notes[0]
  const bassChroma = Note.chroma(bassPc)
  if (bassChroma === undefined) return []

  // 低音置于吉他 6/5 弦中低音区 E2(40)–Eb3(51)
  const bassMidi = 40 + ((bassChroma - 4 + 12) % 12)

  interface VoiceEntry {
    chroma: number
    interval: string
  }

  const rawEntries: VoiceEntry[] = []
  const seenChromas = new Set<number>()
  for (let i = 0; i < parsed.notes.length; i++) {
    const c = Note.chroma(parsed.notes[i])
    if (c === undefined || seenChromas.has(c)) continue
    seenChromas.add(c)
    rawEntries.push({ chroma: c, interval: parsed.intervals[i] ?? '' })
  }

  // 超过 4 音时优先省略纯五音，保留 3/7 与延伸色彩音避免伴奏浑浊
  let upperPool =
    rawEntries.length > 4
      ? rawEntries.filter((e) => e.interval !== '5P')
      : [...rawEntries]

  if (rawEntries.length >= 3) {
    const withoutBass = upperPool.filter((e) => e.chroma !== bassChroma)
    if (withoutBass.length > 0) {
      upperPool = withoutBass
    }
  }

  const minUpper = Math.max(48, bassMidi + 5)
  const result = new Set<number>([bassMidi])

  for (const entry of upperPool) {
    let midi = 48 + entry.chroma
    while (midi < minUpper) {
      midi += 12
    }
    if (midi > 67 && midi - 12 >= minUpper) {
      midi -= 12
    }
    result.add(midi)
  }

  return Array.from(result).sort((a, b) => a - b)
}

function getMetronomePattern(
  timeSignature: string,
  secPerQuarter: number
): { stepSec: number; beatsPerBar: number } {
  const parsed = parseTimeSignature(timeSignature)
  if (!parsed) {
    return { stepSec: secPerQuarter, beatsPerBar: 4 }
  }

  const isCompoundEighth = parsed.den === 8 && parsed.num % 3 === 0
  const stepQuarters = isCompoundEighth ? 1.5 : 4 / parsed.den
  const beatsPerBar = isCompoundEighth ? parsed.num / 3 : parsed.num

  return {
    stepSec: stepQuarters * secPerQuarter,
    beatsPerBar
  }
}

/**
 * 将 Lick 的小节/拍位/延音线展开为精确的相对时间轴，供 Web Audio 调度与三处同步指针使用。
 * - `countInTicks` 位于 `[0, countInSec)`；
 * - `notes`、`beatCursors`、`loopTicks` 的时间戳均相对于循环起点 `0`（范围为 `[0, loopDurationSec)`）。
 */
export function buildPlaybackTimeline(
  lick: Lick,
  effective: EffectiveLickSettings,
  options?: {
    speedRatio?: number
    loopRange?: MeasureRange | null
    countIn?: boolean
  }
): PlaybackTimeline {
  const speedRatio = Math.max(0.25, Math.min(2, options?.speedRatio ?? 1))
  const effectiveBpm = effective.bpm * speedRatio
  const secPerQuarter = 60 / effectiveBpm

  if (lick.measures.length === 0) {
    return {
      effectiveBpm,
      countInSec: 0,
      contentStartSec: 0,
      contentEndSec: 0,
      loopDurationSec: 0,
      notes: [],
      chords: [],
      beatCursors: [],
      countInTicks: [],
      loopTicks: []
    }
  }

  const expandedChords = expandActiveChords(lick.measures)

  const maxIdx = lick.measures.length - 1
  const startM = options?.loopRange
    ? Math.max(0, Math.min(options.loopRange.startMeasure, maxIdx))
    : 0
  const endM = options?.loopRange
    ? Math.max(startM, Math.min(options.loopRange.endMeasure, maxIdx))
    : maxIdx

  const countInTicks: MetronomeTick[] = []
  let countInSec = 0
  if (options?.countIn) {
    const firstTs = lick.measures[startM]?.timeSignature ?? effective.timeSignature
    const pattern = getMetronomePattern(firstTs, secPerQuarter)
    for (let i = 0; i < pattern.beatsPerBar; i++) {
      countInTicks.push({
        timeSec: i * pattern.stepSec,
        isDownbeat: i === 0,
        isCountIn: true,
        beatNumber: i + 1
      })
    }
    countInSec = pattern.beatsPerBar * pattern.stepSec
  }

  const notes: PlaybackNoteEvent[] = []
  const chords: PlaybackChordEvent[] = []
  const beatCursors: PlaybackBeatCursor[] = []
  const loopTicks: MetronomeTick[] = []

  let cursorSec = 0
  let activeTies = new Map<number, PlaybackNoteEvent>()
  let activeChordEvent: PlaybackChordEvent | null = null
  let lastActiveChord: string | undefined
  let activeTs = effective.timeSignature

  for (let mIdx = startM; mIdx <= endM; mIdx++) {
    const measure = lick.measures[mIdx]
    activeTs = measure.timeSignature ?? activeTs
    const measureStartSec = cursorSec

    let measureDurSec = 0
    for (const beat of measure.beats) {
      measureDurSec += beatQuarterLength(beat) * secPerQuarter
    }

    const pattern = getMetronomePattern(activeTs, secPerQuarter)
    let tickIdx = 0
    for (
      let offset = 0;
      offset < measureDurSec - 1e-4 && tickIdx < 32;
      offset += pattern.stepSec
    ) {
      loopTicks.push({
        timeSec: measureStartSec + offset,
        isDownbeat: tickIdx === 0,
        isCountIn: false,
        beatNumber: tickIdx + 1
      })
      tickIdx++
    }

    for (let bIdx = 0; bIdx < measure.beats.length; bIdx++) {
      const beat = measure.beats[bIdx]
      const beatDurSec = beatQuarterLength(beat) * secPerQuarter
      const positions: Array<{ string: number; fret: number; midi: number }> = []
      const nextActiveTies = new Map<number, PlaybackNoteEvent>()

      const activeChord = expandedChords[mIdx]?.[bIdx]?.trim() || undefined
      if (activeChord) {
        const chordChanged = activeChord !== lastActiveChord || Boolean(beat.chord?.trim())
        const shouldTriggerChord = !activeChordEvent || chordChanged || bIdx === 0
        if (shouldTriggerChord) {
          if (activeChordEvent) {
            activeChordEvent.durationSec = Math.max(0.05, cursorSec - activeChordEvent.startSec)
          }
          const midis = buildChordVoicingMidi(activeChord)
          if (midis.length > 0) {
            const ev: PlaybackChordEvent = {
              measureIndex: mIdx,
              beatIndex: bIdx,
              chordSymbol: activeChord,
              midis,
              startSec: cursorSec,
              durationSec: beatDurSec,
              isChordChange: !lastActiveChord || chordChanged
            }
            chords.push(ev)
            activeChordEvent = ev
          } else {
            activeChordEvent = null
          }
        }
        lastActiveChord = activeChord
      } else {
        if (activeChordEvent) {
          activeChordEvent.durationSec = Math.max(0.05, cursorSec - activeChordEvent.startSec)
          activeChordEvent = null
        }
        lastActiveChord = undefined
      }

      if (!beat.rest && beat.notes && beat.notes.length > 0) {
        for (const note of beat.notes) {
          const midi = fretToMidi(note.string, note.fret, effective.tuning, effective.capo)
          const isMuted = note.tech?.includes('mute') ?? false
          if (!isMuted) {
            positions.push({ string: note.string, fret: note.fret, midi })
          }

          const prevTie = activeTies.get(note.string)
          if (prevTie && prevTie.midi === midi && !isMuted && !prevTie.isMuted) {
            prevTie.durationSec += beatDurSec
            if (note.tie) {
              nextActiveTies.set(note.string, prevTie)
            }
          } else {
            const ev: PlaybackNoteEvent = {
              measureIndex: mIdx,
              beatIndex: bIdx,
              string: note.string,
              fret: note.fret,
              midi,
              startSec: cursorSec,
              durationSec: beatDurSec,
              tech: note.tech,
              isMuted
            }
            notes.push(ev)
            if (note.tie) {
              nextActiveTies.set(note.string, ev)
            }
          }
        }
      }

      beatCursors.push({
        measureIndex: mIdx,
        beatIndex: bIdx,
        startSec: cursorSec,
        endSec: cursorSec + beatDurSec,
        positions
      })

      activeTies = nextActiveTies
      cursorSec += beatDurSec
    }
  }

  if (activeChordEvent) {
    activeChordEvent.durationSec = Math.max(0.05, cursorSec - activeChordEvent.startSec)
  }

  return {
    effectiveBpm,
    countInSec,
    contentStartSec: countInSec,
    contentEndSec: countInSec + cursorSec,
    loopDurationSec: cursorSec,
    notes,
    chords,
    beatCursors,
    countInTicks,
    loopTicks
  }
}
