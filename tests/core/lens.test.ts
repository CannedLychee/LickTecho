import { describe, expect, it } from 'vitest'
import {
  analyzeFretboardScope,
  collectScopeNotes,
  resolveNoteDisplay
} from '@core/music'
import {
  STANDARD_TUNING,
  createNewLick,
  createSampleTecho,
  resolveLickSettings
} from '@core/schema'

describe('M3 Lens & Fretboard Scope Analysis', () => {
  it('collects scoped notes across whole lick or selected measure range with propagated chords', () => {
    const sample = createSampleTecho()
    const lick2 = sample.licks[1] // Dm7 -> G7 -> Cmaj7 across 2 measures
    const effective = resolveLickSettings(sample, lick2)

    const allNotes = collectScopeNotes(lick2, effective)
    expect(allNotes).toHaveLength(9)
    expect(allNotes[0].activeChord).toBe('Dm7')
    expect(allNotes[4].activeChord).toBe('G7')
    expect(allNotes[8].activeChord).toBe('Cmaj7')

    const measure2Only = collectScopeNotes(lick2, effective, {
      startMeasure: 1,
      endMeasure: 1
    })
    expect(measure2Only).toHaveLength(1)
    expect(measure2Only[0].measureIndex).toBe(1)
    expect(measure2Only[0].activeChord).toBe('Cmaj7')
    expect(measure2Only[0].orderIndex).toBe(1)
  })

  it('resolves display labels and semantic interval categories across all 4 modes', () => {
    const sample = createSampleTecho()
    const lick2 = sample.licks[1]
    const effective = resolveLickSettings(sample, lick2)

    // 4th string fret 3 = F3 (MIDI 53). In C major: 4 (tension). Under Dm7: b3 (guide). Under G7: b7 (guide).
    const note = { string: 4, fret: 3 }

    expect(resolveNoteDisplay(note, 'Dm7', effective, 'fret')).toMatchObject({
      text: '3',
      category: 'tension'
    })
    expect(resolveNoteDisplay(note, 'Dm7', effective, 'note')).toMatchObject({
      text: 'F',
      category: 'tension'
    })
    expect(resolveNoteDisplay(note, 'Dm7', effective, 'degree')).toMatchObject({
      text: '4',
      category: 'tension'
    })
    expect(resolveNoteDisplay(note, 'Dm7', effective, 'chordTone')).toMatchObject({
      text: 'b3',
      category: 'guide',
      isChordTone: true
    })
    expect(resolveNoteDisplay(note, 'G7', effective, 'chordTone')).toMatchObject({
      text: 'b7',
      category: 'guide',
      isChordTone: true
    })

    // Muted note
    expect(
      resolveNoteDisplay({ string: 3, fret: 5, tech: ['mute'] }, 'Am7', effective, 'note')
    ).toMatchObject({ text: 'x', category: 'chromatic' })
  })

  it('analyzes auto, manual, and full fret windows and flags outside-scale notes', () => {
    const sample = createSampleTecho()
    const lick1 = sample.licks[0] // A minor pentatonic frets 5-8
    const effective = resolveLickSettings(sample, lick1)

    const autoAnalysis = analyzeFretboardScope(lick1, effective)
    expect(autoAnalysis.autoWindow).toEqual({ min: 4, max: 9 })
    expect(autoAnalysis.visibleRange).toEqual({ minFret: 4, maxFret: 9 })
    expect(autoAnalysis.isFullView).toBe(false)
    expect(autoAnalysis.activeChord).toBe('Am7')
    expect(autoAnalysis.activeScale).toEqual({ root: 'A', name: 'minor pentatonic' })
    expect(autoAnalysis.outsideNoteKeys.size).toBe(0)

    const manualLick = {
      ...lick1,
      fretWindow: { mode: 'manual' as const, min: 5, max: 12 }
    }
    const manualAnalysis = analyzeFretboardScope(manualLick, effective)
    expect(manualAnalysis.visibleRange).toEqual({ minFret: 5, maxFret: 12 })

    const fullLick = {
      ...lick1,
      fretWindow: { mode: 'full' as const }
    }
    const fullAnalysis = analyzeFretboardScope(fullLick, effective)
    expect(fullAnalysis.isFullView).toBe(true)
    expect(fullAnalysis.visibleRange).toEqual({ minFret: 0, maxFret: 22 })

    // Add chromatic passing tone Eb (3rd string fret 8) outside A minor pentatonic
    const chromaticLick = createNewLick({
      key: 'A minor',
      scale: { root: 'A', name: 'minor pentatonic' },
      measures: [
        {
          beats: [
            { duration: '4', chord: 'Am7', notes: [{ string: 3, fret: 5 }] },
            { duration: '4', notes: [{ string: 3, fret: 8 }] }
          ]
        }
      ]
    })
    const chromAnalysis = analyzeFretboardScope(chromaticLick, {
      tuning: [...STANDARD_TUNING],
      capo: 0,
      bpm: 100,
      timeSignature: '4/4',
      key: 'A minor'
    })
    expect(chromAnalysis.outsideNoteKeys.has('3:8')).toBe(true)
    expect(chromAnalysis.outsideNoteKeys.has('3:5')).toBe(false)
  })

  it('updates activeChord and window when scoping to a specific measure range', () => {
    const sample = createSampleTecho()
    const lick1 = sample.licks[0] // M1 has Am7 (5-8), M2 has D9 (5-7)
    const effective = resolveLickSettings(sample, lick1)

    const m2Analysis = analyzeFretboardScope(lick1, effective, {
      range: { startMeasure: 1, endMeasure: 1 }
    })
    expect(m2Analysis.activeChord).toBe('D9')
    expect(m2Analysis.scopedNotes).toHaveLength(2)
    expect(m2Analysis.autoWindow).toEqual({ min: 4, max: 9 })
  })
})
