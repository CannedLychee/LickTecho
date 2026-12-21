import { describe, expect, it } from 'vitest'
import {
  addMeasure,
  changeBeatDuration,
  cycleNoteAccidental,
  deleteMeasure,
  deleteNoteOrBeat,
  getMeasureBeatStatus,
  insertBeatAfter,
  moveCursorHorizontal,
  setBeatChord,
  setNoteFret,
  shiftCursorNoteString,
  toggleBeatFlag,
  toggleNoteTech,
  toggleNoteTie,
  type EditorCursor
} from '@core/notation'
import { STANDARD_TUNING, createNewLick, type Lick } from '@core/schema'

function makeTestLick(): Lick {
  return createNewLick({
    id: 'lick_test',
    title: 'Editor Test',
    measures: [
      {
        beats: [
          { duration: '4', notes: [{ string: 3, fret: 5 }] },
          { duration: '4', rest: true },
          { duration: '4', rest: true },
          { duration: '4', rest: true }
        ]
      }
    ]
  })
}

describe('M2 Pure Score Editing Operations', () => {
  it('sets note frets, clears rest, sorts by string, and clamps 0..24', () => {
    let lick = makeTestLick()
    const beat1Cursor: EditorCursor = { measureIndex: 0, beatIndex: 1, string: 4 }
    lick = setNoteFret(lick, beat1Cursor, 7)

    expect(lick.measures[0].beats[1].rest).toBeUndefined()
    expect(lick.measures[0].beats[1].notes).toEqual([{ string: 4, fret: 7 }])

    // Add a higher string (1) on the same beat -> sorted [1, 4]
    lick = setNoteFret(lick, { measureIndex: 0, beatIndex: 1, string: 1 }, 99)
    expect(lick.measures[0].beats[1].notes).toEqual([
      { string: 1, fret: 24 },
      { string: 4, fret: 7 }
    ])

    // Update existing note
    lick = setNoteFret(lick, { measureIndex: 0, beatIndex: 1, string: 4 }, 9)
    expect(lick.measures[0].beats[1].notes).toEqual([
      { string: 1, fret: 24 },
      { string: 4, fret: 9 }
    ])
  })

  it('deletes note -> turns beat into rest -> deletes beat -> deletes measure', () => {
    let lick = makeTestLick()
    let cursor: EditorCursor = { measureIndex: 0, beatIndex: 0, string: 3 }

    // 1. Delete note at (0, 0, 3) -> beat 0 becomes rest
    let res = deleteNoteOrBeat(lick, cursor)
    lick = res.lick
    cursor = res.cursor
    expect(lick.measures[0].beats[0].rest).toBe(true)
    expect(lick.measures[0].beats[0].notes).toBeUndefined()
    expect(lick.measures[0].beats).toHaveLength(4)

    // 2. Delete empty/rest beat at (0, 0) -> 3 beats remain
    res = deleteNoteOrBeat(lick, cursor)
    lick = res.lick
    cursor = res.cursor
    expect(lick.measures[0].beats).toHaveLength(3)

    // 3. Add a 2nd measure and delete its only beat -> 2nd measure removed
    const added = addMeasure(lick, 0)
    lick = added.lick
    cursor = added.cursor
    expect(lick.measures).toHaveLength(2)
    lick.measures[1].beats = [{ duration: '4', rest: true }]
    res = deleteNoteOrBeat(lick, { measureIndex: 1, beatIndex: 0, string: 1 })
    expect(res.lick.measures).toHaveLength(1)
    expect(res.cursor.measureIndex).toBe(0)
  })

  it('moves cursor horizontally and auto-appends beat or new measure appropriately', () => {
    // Under-filled 4/4 measure (2 quarters) -> autoAppend adds a beat inside current measure
    const underLick = createNewLick({
      measures: [
        {
          beats: [
            { duration: '4', notes: [{ string: 2, fret: 5 }] },
            { duration: '4', notes: [{ string: 2, fret: 8 }] }
          ]
        }
      ]
    })

    const appendInBar = moveCursorHorizontal(
      underLick,
      { measureIndex: 0, beatIndex: 1, string: 2 },
      1,
      { autoAppend: true, effectiveTimeSignature: '4/4' }
    )
    expect(appendInBar.lick.measures).toHaveLength(1)
    expect(appendInBar.lick.measures[0].beats).toHaveLength(3)
    expect(appendInBar.cursor).toEqual({ measureIndex: 0, beatIndex: 2, string: 2 })

    // Full 4/4 measure -> autoAppend opens a new measure
    const fullLick = makeTestLick()
    const appendNewBar = moveCursorHorizontal(
      fullLick,
      { measureIndex: 0, beatIndex: 3, string: 1 },
      1,
      { autoAppend: true, effectiveTimeSignature: '4/4' }
    )
    expect(appendNewBar.lick.measures).toHaveLength(2)
    expect(appendNewBar.cursor).toEqual({ measureIndex: 1, beatIndex: 0, string: 1 })

    // Moving left across measure boundary lands on previous measure's last beat
    const moveBack = moveCursorHorizontal(
      appendNewBar.lick,
      { measureIndex: 1, beatIndex: 0, string: 1 },
      -1
    )
    expect(moveBack.cursor).toEqual({ measureIndex: 0, beatIndex: 3, string: 1 })
  })

  it('changes beat duration, flags, techniques (with mutual exclusion), tie, accidental & chord', () => {
    let lick = makeTestLick()
    const c: EditorCursor = { measureIndex: 0, beatIndex: 0, string: 3 }

    lick = changeBeatDuration(lick, c, 'shorter')
    expect(lick.measures[0].beats[0].duration).toBe('8')
    lick = changeBeatDuration(lick, c, 'longer')
    expect(lick.measures[0].beats[0].duration).toBe('4')

    lick = toggleBeatFlag(lick, c, 'dotted')
    lick = toggleBeatFlag(lick, c, 'triplet')
    expect(lick.measures[0].beats[0].dotted).toBe(true)
    expect(lick.measures[0].beats[0].triplet).toBe(true)

    // Techniques & mutual exclusion
    lick = toggleNoteTech(lick, c, 'hammer-on')
    expect(lick.measures[0].beats[0].notes?.[0].tech).toEqual(['hammer-on'])
    lick = toggleNoteTech(lick, c, 'pull-off')
    expect(lick.measures[0].beats[0].notes?.[0].tech).toEqual(['pull-off'])
    lick = toggleNoteTech(lick, c, 'bend-half')
    lick = toggleNoteTech(lick, c, 'bend-full')
    expect(lick.measures[0].beats[0].notes?.[0].tech).toEqual(['pull-off', 'bend-full'])

    // Tie & accidental cycle
    lick = toggleNoteTie(lick, c)
    expect(lick.measures[0].beats[0].notes?.[0].tie).toBe(true)

    lick = cycleNoteAccidental(lick, c)
    expect(lick.measures[0].beats[0].notes?.[0].accidental).toBe('#')
    lick = cycleNoteAccidental(lick, c)
    expect(lick.measures[0].beats[0].notes?.[0].accidental).toBe('b')
    lick = cycleNoteAccidental(lick, c)
    expect(lick.measures[0].beats[0].notes?.[0].accidental).toBe('n')
    lick = cycleNoteAccidental(lick, c)
    expect(lick.measures[0].beats[0].notes?.[0].accidental).toBeUndefined()

    // Chord
    lick = setBeatChord(lick, c, ' Am7 ')
    expect(lick.measures[0].beats[0].chord).toBe('Am7')
    lick = setBeatChord(lick, c, '   ')
    expect(lick.measures[0].beats[0].chord).toBeUndefined()

    // Rest clears notes
    lick = toggleBeatFlag(lick, c, 'rest')
    expect(lick.measures[0].beats[0].rest).toBe(true)
    expect(lick.measures[0].beats[0].notes).toBeUndefined()
  })

  it('shifts cursor note to adjacent string keeping MIDI and rejects occupied/out-of-range targets', () => {
    // 3 string 7 fret (D4) -> up to 2 string 3 fret, down to 4 string 12 fret
    let lick = createNewLick({
      measures: [
        {
          beats: [
            {
              duration: '4',
              notes: [{ string: 3, fret: 7, tech: ['vibrato'] }]
            }
          ]
        }
      ]
    })

    const up = shiftCursorNoteString(
      lick,
      { measureIndex: 0, beatIndex: 0, string: 3 },
      'up',
      STANDARD_TUNING,
      0
    )
    expect(up.shifted).toBe(true)
    expect(up.cursor.string).toBe(2)
    expect(up.lick.measures[0].beats[0].notes).toEqual([
      { string: 2, fret: 3, tech: ['vibrato'] }
    ])

    // Moving down to 3 string when 3 string is already occupied should reject
    lick = setNoteFret(up.lick, { measureIndex: 0, beatIndex: 0, string: 3 }, 5)
    const blocked = shiftCursorNoteString(
      lick,
      { measureIndex: 0, beatIndex: 0, string: 2 },
      'down',
      STANDARD_TUNING,
      0
    )
    expect(blocked.shifted).toBe(false)
  })

  it('inserts beats, adds/deletes measures, and checks measure beat status', () => {
    let lick = makeTestLick()
    expect(getMeasureBeatStatus(lick.measures[0], '4/4')).toMatchObject({
      actualQuarters: 4,
      expectedQuarters: 4,
      status: 'ok'
    })

    const inserted = insertBeatAfter(lick, { measureIndex: 0, beatIndex: 0, string: 1 })
    lick = inserted.lick
    expect(getMeasureBeatStatus(lick.measures[0], '4/4')).toMatchObject({
      actualQuarters: 5,
      expectedQuarters: 4,
      status: 'over'
    })
    expect(getMeasureBeatStatus(lick.measures[0], 'free').status).toBe('free')

    const underMeasure = { beats: [{ duration: '4' as const, rest: true }] }
    expect(getMeasureBeatStatus(underMeasure, '4/4').status).toBe('under')

    const deletedOnly = deleteMeasure(createNewLick({ measures: [underMeasure] }), 0)
    expect(deletedOnly.lick.measures).toHaveLength(1)
    expect(deletedOnly.lick.measures[0].beats).toHaveLength(4)
  })
})
