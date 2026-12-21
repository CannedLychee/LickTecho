import { describe, expect, it } from 'vitest'
import {
  batchChangeDuration,
  batchShiftString,
  batchToggleBeatFlag,
  batchToggleTech,
  copySelectedBeats,
  deleteSelectedBeats,
  getSelectedBeatAddresses,
  isBeatInSelection,
  normalizeBeatSelection,
  pasteBeatsAtCursor,
  selectAllLickBeats,
  stepBeatAddress,
  type BeatSelection
} from '@core/notation'
import { STANDARD_TUNING, createNewLick, type Lick } from '@core/schema'

function makeMultiMeasureLick(): Lick {
  return createNewLick({
    id: 'lick_sel',
    title: 'Selection Test',
    measures: [
      {
        beats: [
          { duration: '4', chord: 'Dm7', notes: [{ string: 2, fret: 6 }] },
          { duration: '8', notes: [{ string: 2, fret: 8 }] },
          { duration: '8', notes: [{ string: 3, fret: 7, tech: ['hammer-on'] }] }
        ]
      },
      {
        beats: [
          { duration: '4', chord: 'G7', notes: [{ string: 3, fret: 5 }] },
          { duration: '4', rest: true },
          { duration: '4', rest: true }
        ]
      },
      {
        beats: [
          { duration: '2', chord: 'Cmaj7', notes: [{ string: 4, fret: 5 }] },
          { duration: '2', rest: true }
        ]
      }
    ]
  })
}

describe('Multi-Beat Selection & Batch Operations', () => {
  it('normalizes reversed cross-measure selection, enumerates addresses, and steps cleanly', () => {
    const lick = makeMultiMeasureLick()
    const reversed: BeatSelection = {
      anchor: { measureIndex: 1, beatIndex: 0 },
      focus: { measureIndex: 0, beatIndex: 1 }
    }

    const norm = normalizeBeatSelection(lick, reversed)
    expect(norm.start).toEqual({ measureIndex: 0, beatIndex: 1 })
    expect(norm.end).toEqual({ measureIndex: 1, beatIndex: 0 })
    expect(norm.count).toBe(3)

    expect(getSelectedBeatAddresses(lick, reversed)).toEqual([
      { measureIndex: 0, beatIndex: 1 },
      { measureIndex: 0, beatIndex: 2 },
      { measureIndex: 1, beatIndex: 0 }
    ])

    expect(isBeatInSelection(lick, reversed, 0, 2)).toBe(true)
    expect(isBeatInSelection(lick, reversed, 0, 0)).toBe(false)
    expect(isBeatInSelection(lick, reversed, 1, 1)).toBe(false)

    // stepBeatAddress crosses measure boundaries and clamps at ends
    expect(stepBeatAddress(lick, { measureIndex: 0, beatIndex: 2 }, 1)).toEqual({
      measureIndex: 1,
      beatIndex: 0
    })
    expect(stepBeatAddress(lick, { measureIndex: 1, beatIndex: 0 }, -1)).toEqual({
      measureIndex: 0,
      beatIndex: 2
    })
    expect(stepBeatAddress(lick, { measureIndex: 0, beatIndex: 0 }, -1)).toEqual({
      measureIndex: 0,
      beatIndex: 0
    })

    const all = selectAllLickBeats(lick)
    expect(all).toEqual({
      anchor: { measureIndex: 0, beatIndex: 0 },
      focus: { measureIndex: 2, beatIndex: 1 }
    })
    expect(normalizeBeatSelection(lick, all!).count).toBe(8)
  })

  it('deep-clones copied beats and pastes cleanly across rest slots, active notes, and selections', () => {
    const lick = makeMultiMeasureLick()
    const selection: BeatSelection = {
      anchor: { measureIndex: 0, beatIndex: 0 },
      focus: { measureIndex: 0, beatIndex: 1 }
    }

    const copied = copySelectedBeats(lick, selection)
    expect(copied).toHaveLength(2)

    // Mutating clipboard does not affect source lick
    copied[0].notes![0].fret = 99
    expect(lick.measures[0].beats[0].notes![0].fret).toBe(6)

    // Restore original copy and paste onto consecutive empty rest slots in measure 1
    const cleanCopy = copySelectedBeats(lick, selection)
    const pastedOverRests = pasteBeatsAtCursor(
      lick,
      { measureIndex: 1, beatIndex: 1, string: 2 },
      cleanCopy
    )
    expect(pastedOverRests.lick.measures[1].beats).toHaveLength(3)
    expect(pastedOverRests.lick.measures[1].beats[1].notes?.[0].fret).toBe(6)
    expect(pastedOverRests.lick.measures[1].beats[2].notes?.[0].fret).toBe(8)
    expect(pastedOverRests.cursor).toEqual({ measureIndex: 1, beatIndex: 2, string: 2 })

    // Pasting when cursor sits on a beat with notes inserts right after it
    const insertedAfter = pasteBeatsAtCursor(
      lick,
      { measureIndex: 0, beatIndex: 0, string: 2 },
      [cleanCopy[1]]
    )
    expect(insertedAfter.lick.measures[0].beats).toHaveLength(4)
    expect(insertedAfter.lick.measures[0].beats[1].notes?.[0].fret).toBe(8)
    expect(insertedAfter.cursor).toEqual({ measureIndex: 0, beatIndex: 1, string: 2 })

    // Pasting with a cross-measure selection replaces the entire range and drops emptied measures
    const crossSel: BeatSelection = {
      anchor: { measureIndex: 0, beatIndex: 2 },
      focus: { measureIndex: 2, beatIndex: 0 }
    }
    const replaced = pasteBeatsAtCursor(
      lick,
      { measureIndex: 0, beatIndex: 2, string: 2 },
      cleanCopy,
      crossSel
    )
    // Measure 0 keeps beat 0,1 + 2 pasted beats = 4; Measure 1 completely emptied & pruned; Measure 2 keeps beat 1
    expect(replaced.lick.measures).toHaveLength(2)
    expect(replaced.lick.measures[0].beats).toHaveLength(4)
    expect(replaced.lick.measures[1].beats).toHaveLength(1)
    expect(replaced.selection).toBeNull()
  })

  it('performs two-stage smart delete and preserves at least one empty measure', () => {
    const lick = makeMultiMeasureLick()
    const sel: BeatSelection = {
      anchor: { measureIndex: 0, beatIndex: 1 },
      focus: { measureIndex: 1, beatIndex: 2 }
    }

    // Stage 1: selection contains notes -> clears notes to rests, preserves chords/durations and selection
    const stage1 = deleteSelectedBeats(lick, sel, 'smart', 2)
    expect(stage1.selection).not.toBeNull()
    expect(stage1.lick.measures[0].beats).toHaveLength(3)
    expect(stage1.lick.measures[0].beats[1].rest).toBe(true)
    expect(stage1.lick.measures[0].beats[1].notes).toBeUndefined()
    expect(stage1.lick.measures[1].beats[0].chord).toBe('G7')
    expect(stage1.lick.measures[1].beats[0].rest).toBe(true)

    // Stage 2: all selected beats are already rests -> removes beats and prunes emptied measure 1
    const stage2 = deleteSelectedBeats(stage1.lick, stage1.selection!, 'smart', 2)
    expect(stage2.selection).toBeNull()
    expect(stage2.lick.measures).toHaveLength(2)
    expect(stage2.lick.measures[0].beats).toHaveLength(1)
    expect(stage2.lick.measures[1].beats).toHaveLength(2)

    // Deleting every beat in the entire lick always leaves 1 empty rest measure
    const allSel = selectAllLickBeats(lick)!
    const wipedAll = deleteSelectedBeats(lick, allSel, 'remove-beats', 1)
    expect(wipedAll.lick.measures).toHaveLength(1)
    expect(wipedAll.lick.measures[0].beats).toHaveLength(4)
    expect(wipedAll.lick.measures[0].beats.every((b) => b.rest === true)).toBe(true)
    expect(wipedAll.cursor).toEqual({ measureIndex: 0, beatIndex: 0, string: 1 })
  })

  it('batch updates duration, beat flags, techniques with mutual exclusion, and string shifting', () => {
    const lick = makeMultiMeasureLick()
    const sel: BeatSelection = {
      anchor: { measureIndex: 0, beatIndex: 0 },
      focus: { measureIndex: 0, beatIndex: 2 }
    }

    // Batch duration fixed + relative step
    const allSixteenth = batchChangeDuration(lick, sel, '16')
    expect(allSixteenth.measures[0].beats.map((b) => b.duration)).toEqual(['16', '16', '16'])
    const allEighth = batchChangeDuration(allSixteenth, sel, 'longer')
    expect(allEighth.measures[0].beats.map((b) => b.duration)).toEqual(['8', '8', '8'])

    // Smart beat flag toggle: turns on if any beat lacks flag, turns off only when all have it
    const withDotted = batchToggleBeatFlag(lick, sel, 'dotted')
    expect(withDotted.measures[0].beats.every((b) => b.dotted === true)).toBe(true)
    const withoutDotted = batchToggleBeatFlag(withDotted, sel, 'dotted')
    expect(withoutDotted.measures[0].beats.every((b) => b.dotted === undefined)).toBe(true)

    // Tech toggle: beat 2 has hammer-on; toggling pull-off replaces hammer-on and adds to all
    const withPullOff = batchToggleTech(lick, sel, 'pull-off')
    expect(withPullOff.measures[0].beats[0].notes![0].tech).toEqual(['pull-off'])
    expect(withPullOff.measures[0].beats[2].notes![0].tech).toEqual(['pull-off'])
    // Toggling pull-off again when all have it clears it from all notes
    const clearedPullOff = batchToggleTech(withPullOff, sel, 'pull-off')
    expect(clearedPullOff.measures[0].beats.every((b) => b.notes![0].tech === undefined)).toBe(true)

    // Batch shift string down (toward thicker strings -> 'down' moves string 2 -> 3, string 3 -> 4)
    const shifted = batchShiftString(lick, sel, 'down', STANDARD_TUNING, 0)
    expect(shifted.shiftedCount).toBe(3)
    expect(shifted.lick.measures[0].beats[0].notes![0]).toMatchObject({ string: 3, fret: 10 })
    expect(shifted.lick.measures[0].beats[1].notes![0]).toMatchObject({ string: 3, fret: 12 })
    expect(shifted.lick.measures[0].beats[2].notes![0]).toMatchObject({ string: 4, fret: 12 })
  })
})
