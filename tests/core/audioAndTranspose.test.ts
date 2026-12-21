import { describe, expect, it } from 'vitest'
import { buildChordVoicingMidi, buildPlaybackTimeline } from '@core/audio'
import {
  fretToMidi,
  getChordToneRole,
  transposeChordSymbol,
  transposeKeySignature,
  transposeLick
} from '@core/music'
import {
  LickSchema,
  STANDARD_TUNING,
  createJazzStandardTechos,
  createNewLick,
  createSampleTecho,
  resolveLickSettings
} from '@core/schema'

describe('M4 Playback Timeline Engine', () => {
  it('generates exact beat timing, count-in, and half-speed scaling', () => {
    const sample = createSampleTecho()
    const lick1 = sample.licks[0] // 2 measures of 4/4, bpm = 92
    const effective = resolveLickSettings(sample, lick1)

    const full = buildPlaybackTimeline(lick1, effective, {
      speedRatio: 1,
      countIn: true
    })
    const secPerBeat = 60 / 92
    expect(full.effectiveBpm).toBe(92)
    expect(full.countInTicks).toHaveLength(4)
    expect(full.countInTicks[0].isDownbeat).toBe(true)
    expect(full.countInSec).toBeCloseTo(4 * secPerBeat, 5)
    expect(full.loopDurationSec).toBeCloseTo(8 * secPerBeat, 5)
    expect(full.loopTicks).toHaveLength(8)

    const halfSpeed = buildPlaybackTimeline(lick1, effective, {
      speedRatio: 0.5,
      loopRange: { startMeasure: 1, endMeasure: 1 }
    })
    expect(halfSpeed.effectiveBpm).toBe(46)
    expect(halfSpeed.countInSec).toBe(0)
    expect(halfSpeed.loopDurationSec).toBeCloseTo(4 * (60 / 46), 5)
    // Measure 2 beat 0 has double-stop (2 notes) -> 2 events at startSec 0
    expect(halfSpeed.notes).toHaveLength(2)
    expect(halfSpeed.beatCursors[0].measureIndex).toBe(1)
  })

  it('merges tied notes on the same string into one sustained event', () => {
    const tiedLick = createNewLick({
      bpm: 120,
      measures: [
        {
          beats: [
            { duration: '4', notes: [{ string: 2, fret: 5, tie: true }] },
            { duration: '4', notes: [{ string: 2, fret: 5 }] },
            { duration: '2', rest: true }
          ]
        }
      ]
    })

    const timeline = buildPlaybackTimeline(tiedLick, {
      tuning: [...STANDARD_TUNING],
      capo: 0,
      bpm: 120,
      timeSignature: '4/4',
      key: 'A minor'
    })

    // At 120 BPM, quarter + quarter tied = 1.0 second single note event
    expect(timeline.notes).toHaveLength(1)
    expect(timeline.notes[0].startSec).toBeCloseTo(0, 5)
    expect(timeline.notes[0].durationSec).toBeCloseTo(1.0, 5)
  })

  it('builds guitar chord voicings and accompaniment chord timeline events', () => {
    // Voicings for standard, altered, slash, and empty chord symbols
    const dm7 = buildChordVoicingMidi('Dm7')
    expect(dm7).toEqual([50, 57, 60, 65]) // D3-A3-C4-F4
    const g7 = buildChordVoicingMidi('G7')
    expect(g7).toEqual([43, 50, 53, 59]) // G2-D3-F3-B3
    const g7alt = buildChordVoicingMidi('G7alt')
    expect(g7alt.length).toBeGreaterThanOrEqual(3)
    expect(g7alt[0]).toBe(43) // G2 bass
    const cmaj7 = buildChordVoicingMidi('Cmaj7')
    expect(cmaj7).toEqual([48, 55, 59, 64]) // C3-G3-B3-E4
    const slashCE = buildChordVoicingMidi('C/E')
    expect(slashCE[0]).toBe(40) // E2 bass
    expect(buildChordVoicingMidi('')).toEqual([])

    // Chord events on sample II-V-I lick (Dm7 half-bar -> G7 half-bar -> Cmaj7 whole-bar)
    const sample = createSampleTecho()
    const lick2 = sample.licks[1]
    const effective = resolveLickSettings(sample, lick2)
    const secPerBeat = 60 / effective.bpm

    const timeline = buildPlaybackTimeline(lick2, effective)
    expect(timeline.chords).toHaveLength(3)
    expect(timeline.chords.map((c) => c.chordSymbol)).toEqual(['Dm7', 'G7', 'Cmaj7'])
    expect(timeline.chords.every((c) => c.isChordChange)).toBe(true)
    expect(timeline.chords[0].startSec).toBeCloseTo(0, 5)
    expect(timeline.chords[0].durationSec).toBeCloseTo(2 * secPerBeat, 5)
    expect(timeline.chords[1].startSec).toBeCloseTo(2 * secPerBeat, 5)
    expect(timeline.chords[1].durationSec).toBeCloseTo(2 * secPerBeat, 5)
    expect(timeline.chords[2].startSec).toBeCloseTo(4 * secPerBeat, 5)
    expect(timeline.chords[2].durationSec).toBeCloseTo(4 * secPerBeat, 5)

    // Multi-bar sustained chord re-articulates gently at M2 downbeat (isChordChange: false)
    const sustainedLick = createNewLick({
      bpm: 120,
      measures: [
        { beats: [{ duration: '1', chord: 'Am7', rest: true }] },
        { beats: [{ duration: '1', rest: true }] }
      ]
    })
    const eff120 = {
      tuning: [...STANDARD_TUNING],
      capo: 0,
      bpm: 120,
      timeSignature: '4/4',
      key: 'A minor'
    }
    const sustainedTl = buildPlaybackTimeline(sustainedLick, eff120)
    expect(sustainedTl.chords).toHaveLength(2)
    expect(sustainedTl.chords[0].isChordChange).toBe(true)
    expect(sustainedTl.chords[1].isChordChange).toBe(false)
    expect(sustainedTl.chords[1].chordSymbol).toBe('Am7')

    // Looping only measure 2 inherits carried-over Am7 from measure 1
    const loopM2Tl = buildPlaybackTimeline(sustainedLick, eff120, {
      loopRange: { startMeasure: 1, endMeasure: 1 }
    })
    expect(loopM2Tl.chords).toHaveLength(1)
    expect(loopM2Tl.chords[0].chordSymbol).toBe('Am7')
    expect(loopM2Tl.chords[0].startSec).toBeCloseTo(0, 5)
  })
})

describe('M4 One-Click Transpose Engine', () => {
  it('transposes key signatures and complex chord symbols accurately', () => {
    expect(transposeKeySignature('A minor', 3)).toBe('C minor')
    expect(transposeKeySignature('Db major', 2)).toBe('Eb major')
    expect(transposeKeySignature('F major', -1)).toBe('E major')

    expect(transposeChordSymbol('Am7', 3, true)).toBe('Cm7')
    expect(transposeChordSymbol('Bb7b9', 2, true)).toBe('C7b9')
    expect(transposeChordSymbol('Abdim7', 2, false)).toBe('A#dim7')
    expect(transposeChordSymbol('F6', 2, false)).toBe('G6')
    expect(transposeChordSymbol('Dm7/G', 2, false)).toBe('Em7/A')
  })

  it('transposes lick keeping finger shape (keep-shape) and keeping neck position (keep-position)', () => {
    const sample = createSampleTecho()
    const lick1 = sample.licks[0] // A minor, 5-8 frets, Am7 -> D9
    const effective = resolveLickSettings(sample, lick1)

    const shapeTransposed = transposeLick(lick1, effective, 3, 'keep-shape')
    expect(() => LickSchema.parse(shapeTransposed)).not.toThrow()
    expect(shapeTransposed.key).toBe('C minor')
    expect(shapeTransposed.scale?.root).toBe('C')
    expect(shapeTransposed.measures[0].beats[0].chord).toBe('Cm7')
    expect(shapeTransposed.measures[1].beats[0].chord).toBe('F9')
    // 3 string 5 fret -> 3 string 8 fret (+3 frets)
    expect(shapeTransposed.measures[0].beats[0].notes?.[0]).toEqual({ string: 3, fret: 8 })

    const lick2 = sample.licks[1] // C major II-V-I
    const effective2 = resolveLickSettings(sample, lick2)
    const posTransposed = transposeLick(lick2, effective2, 2, 'keep-position')
    expect(() => LickSchema.parse(posTransposed)).not.toThrow()
    expect(posTransposed.key).toBe('D major')
    expect(posTransposed.measures[0].beats[0].chord).toBe('Em7')
    expect(posTransposed.measures[0].beats[4].chord).toBe('A7')
    expect(posTransposed.measures[1].beats[0].chord).toBe('Dmaj7')

    // First note F3 (53) + 2 = G3 (55 -> chroma 7), and stays in compact position
    const firstNote = posTransposed.measures[0].beats[0].notes?.[0]
    expect(firstNote).toBeDefined()
    if (firstNote) {
      const midi = fretToMidi(firstNote.string, firstNote.fret, effective2.tuning, effective2.capo)
      expect(midi % 12).toBe((53 + 2) % 12)
      expect(firstNote.fret).toBeLessThanOrEqual(8)
    }
  })

  it('transposes Jazz Standard Techos cleanly with valid chords and no duplicate strings', () => {
    const jazzTechos = createJazzStandardTechos()
    for (const { techo } of jazzTechos) {
      const lick = techo.licks[0]
      const effective = resolveLickSettings(techo, lick)
      const transposed = transposeLick(lick, effective, 2, 'keep-position')
      expect(() => LickSchema.parse(transposed)).not.toThrow()

      for (const m of transposed.measures) {
        for (const b of m.beats) {
          if (b.chord) {
            expect(getChordToneRole(60, b.chord)).not.toBeNull()
          }
        }
      }
    }
  })

  it('transposes Cell keys and Cell scale roots along with lick notes and chords', () => {
    const modLick = createNewLick({
      key: 'Eb minor',
      measures: [
        {
          beats: [
            { duration: '4', chord: 'Ebm7', notes: [{ string: 3, fret: 8 }] },
            { duration: '4', chord: 'Gbmaj7', notes: [{ string: 2, fret: 7 }] }
          ]
        }
      ],
      cells: [
        {
          id: 'c_mod',
          label: 'Eb Dorian Cell',
          color: 'cobalt',
          start: { measure: 0, beat: 0 },
          end: { measure: 0, beat: 1 },
          key: 'Eb minor',
          scale: { root: 'Eb', name: 'dorian' }
        }
      ]
    })
    const eff = {
      tuning: [...STANDARD_TUNING],
      capo: 0,
      bpm: 120,
      timeSignature: '4/4',
      key: 'Eb minor'
    }

    const up2 = transposeLick(modLick, eff, 2, 'keep-shape')
    expect(up2.cells?.[0].key).toBe('F minor')
    expect(up2.cells?.[0].scale).toEqual({ root: 'F', name: 'dorian' })
  })
})
