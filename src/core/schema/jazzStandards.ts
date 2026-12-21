import {
  FILE_TYPE,
  SCHEMA_VERSION,
  STANDARD_TUNING,
  TECHO_FILE_EXTENSION,
  type TechoFile
} from './techoSchema'

export interface SeedTechoEntry {
  fileName: string
  techo: TechoFile
}

export function createJazzStandardTechos(): SeedTechoEntry[] {
  const timestamp = '2026-12-17T13:40:00+08:00'

  const bodyAndSoul: TechoFile = {
    schemaVersion: SCHEMA_VERSION,
    type: FILE_TYPE,
    id: 'techo_jazz_body_and_soul',
    title: 'Body and Soul（爵士标准曲）',
    author: 'Johnny Green',
    tags: ['jazz', 'standard', 'ballad'],
    notes: '经典 Db 大调爵士抒情标准曲，A 段以 Ebm7 → Bb7b9 → Ebm7 → Ab7 → Dbmaj7 展开。',
    createdAt: timestamp,
    updatedAt: timestamp,
    defaults: {
      tuning: [...STANDARD_TUNING],
      capo: 0,
      bpm: 68,
      timeSignature: '4/4',
      key: 'Db major'
    },
    licks: [
      {
        id: 'lick_body_and_soul_head',
        title: 'A 段主题旋律（Db 大调）',
        tags: ['melody', 'ballad'],
        notes: '3–6 品把位演奏：注意第 1 小节切分上行至 Bb7b9 延伸音，第 2 小节落到高音 Bb4。',
        bpm: 68,
        key: 'Db major',
        scale: { root: 'Db', name: 'major' },
        fretWindow: { mode: 'auto' },
        measures: [
          {
            timeSignature: '4/4',
            beats: [
              { duration: '8', rest: true },
              { duration: '8', chord: 'Ebm7', notes: [{ string: 3, fret: 3 }] },
              { duration: '8', notes: [{ string: 3, fret: 6 }] },
              { duration: '8', notes: [{ string: 2, fret: 4 }] },
              { duration: '4', chord: 'Bb7b9', notes: [{ string: 2, fret: 6 }] },
              { duration: '4', notes: [{ string: 3, fret: 3 }] }
            ]
          },
          {
            beats: [
              { duration: '4', dotted: true, chord: 'Ebm7', notes: [{ string: 1, fret: 6 }] },
              { duration: '8', notes: [{ string: 1, fret: 4 }] },
              { duration: '4', chord: 'Ab7', notes: [{ string: 2, fret: 7 }] },
              { duration: '4', notes: [{ string: 2, fret: 6 }] }
            ]
          },
          {
            beats: [
              { duration: '4', chord: 'Dbmaj7', notes: [{ string: 2, fret: 4 }] },
              { duration: '8', notes: [{ string: 3, fret: 6 }] },
              { duration: '8', notes: [{ string: 2, fret: 4 }] },
              { duration: '4', chord: 'Gb7', notes: [{ string: 2, fret: 6 }] },
              { duration: '4', notes: [{ string: 2, fret: 7 }] }
            ]
          },
          {
            beats: [
              { duration: '2', chord: 'Fm7', notes: [{ string: 1, fret: 4, tech: ['vibrato'] }] },
              { duration: '4', chord: 'Bb7', notes: [{ string: 2, fret: 6 }] },
              { duration: '4', rest: true }
            ]
          }
        ]
      }
    ]
  }

  const honeysuckleRose: TechoFile = {
    schemaVersion: SCHEMA_VERSION,
    type: FILE_TYPE,
    id: 'techo_jazz_honeysuckle_rose',
    title: 'Honeysuckle Rose（爵士标准曲）',
    author: 'Fats Waller',
    tags: ['jazz', 'standard', 'swing'],
    notes: '经典 F 大调摇摆标准曲，A 段围绕 Gm7 → C7 的二五连接动机反复与转折。',
    createdAt: timestamp,
    updatedAt: timestamp,
    defaults: {
      tuning: [...STANDARD_TUNING],
      capo: 0,
      bpm: 138,
      timeSignature: '4/4',
      key: 'F major'
    },
    licks: [
      {
        id: 'lick_honeysuckle_rose_head',
        title: 'A 段经典摇摆主题（F 大调）',
        tags: ['melody', 'swing', 'ii-v'],
        notes: '5–8 品把位：四音动机分别落在 Gm7 的 5 音（D）与 C7 的 5 音（G）上形成呼应。',
        bpm: 138,
        key: 'F major',
        scale: { root: 'F', name: 'major' },
        fretWindow: { mode: 'auto' },
        measures: [
          {
            timeSignature: '4/4',
            beats: [
              { duration: '8', chord: 'Gm7', notes: [{ string: 3, fret: 7 }] },
              { duration: '8', notes: [{ string: 2, fret: 5 }] },
              { duration: '8', notes: [{ string: 2, fret: 6 }] },
              { duration: '8', notes: [{ string: 3, fret: 7 }] },
              { duration: '4', notes: [{ string: 1, fret: 5 }] },
              { duration: '4', notes: [{ string: 1, fret: 5 }] }
            ]
          },
          {
            beats: [
              { duration: '8', chord: 'C7', notes: [{ string: 2, fret: 8 }] },
              { duration: '8', notes: [{ string: 2, fret: 6 }] },
              { duration: '8', notes: [{ string: 2, fret: 5 }] },
              { duration: '8', notes: [{ string: 3, fret: 7 }] },
              { duration: '4', notes: [{ string: 2, fret: 8 }] },
              { duration: '4', notes: [{ string: 2, fret: 8 }] }
            ]
          },
          {
            beats: [
              { duration: '8', chord: 'Gm7', notes: [{ string: 3, fret: 7 }] },
              { duration: '8', notes: [{ string: 2, fret: 5 }] },
              { duration: '8', notes: [{ string: 2, fret: 6 }] },
              { duration: '8', notes: [{ string: 3, fret: 7 }] },
              { duration: '4', notes: [{ string: 1, fret: 5 }] },
              { duration: '4', notes: [{ string: 1, fret: 6 }] }
            ]
          },
          {
            beats: [
              { duration: '4', dotted: true, chord: 'C7', notes: [{ string: 2, fret: 8 }] },
              { duration: '8', notes: [{ string: 2, fret: 5 }] },
              { duration: '4', notes: [{ string: 3, fret: 7 }] },
              { duration: '4', notes: [{ string: 3, fret: 5 }] }
            ]
          },
          {
            beats: [
              { duration: '2', chord: 'Fmaj7', notes: [{ string: 1, fret: 5, tech: ['vibrato'] }] },
              { duration: '2', rest: true }
            ]
          }
        ]
      }
    ]
  }

  const georgiaOnMyMind: TechoFile = {
    schemaVersion: SCHEMA_VERSION,
    type: FILE_TYPE,
    id: 'techo_jazz_georgia_on_my_mind',
    title: 'Georgia on My Mind（爵士标准曲）',
    author: 'Hoagy Carmichael',
    tags: ['jazz', 'standard', 'ballad'],
    notes: '经典 F 大调灵魂抒情标准曲，涵盖 Fmaj7 → A7 → Dm7 → Bb7 → Bdim7 的色彩进行。',
    createdAt: timestamp,
    updatedAt: timestamp,
    defaults: {
      tuning: [...STANDARD_TUNING],
      capo: 0,
      bpm: 76,
      timeSignature: '4/4',
      key: 'F major'
    },
    licks: [
      {
        id: 'lick_georgia_head',
        title: 'A 段主旋律与 1-6-2-5 转调（F 大调）',
        tags: ['melody', 'ballad'],
        notes: '5–8 品把位：注意第 3 小节 Bdim7 经过时旋律音 D 与 F 的导向张力。',
        bpm: 76,
        key: 'F major',
        scale: { root: 'F', name: 'major' },
        fretWindow: { mode: 'auto' },
        measures: [
          {
            timeSignature: '4/4',
            beats: [
              { duration: '4', dotted: true, chord: 'Fmaj7', notes: [{ string: 1, fret: 5 }] },
              { duration: '8', notes: [{ string: 2, fret: 8 }] },
              { duration: '2', notes: [{ string: 2, fret: 6, tech: ['vibrato'] }] }
            ]
          },
          {
            beats: [
              { duration: '4', chord: 'A7', notes: [{ string: 2, fret: 5 }] },
              { duration: '4', notes: [{ string: 2, fret: 8 }] },
              { duration: '4', chord: 'Dm7', notes: [{ string: 2, fret: 6 }] },
              { duration: '4', notes: [{ string: 3, fret: 7 }] }
            ]
          },
          {
            beats: [
              { duration: '4', dotted: true, chord: 'Bb7', notes: [{ string: 3, fret: 7 }] },
              { duration: '8', notes: [{ string: 3, fret: 5 }] },
              { duration: '4', chord: 'Bdim7', notes: [{ string: 3, fret: 7 }] },
              { duration: '4', notes: [{ string: 2, fret: 6 }] }
            ]
          },
          {
            beats: [
              { duration: '4', chord: 'Am7', notes: [{ string: 2, fret: 8 }] },
              { duration: '4', chord: 'D7', notes: [{ string: 2, fret: 7 }] },
              { duration: '4', chord: 'Gm7', notes: [{ string: 2, fret: 8 }] },
              { duration: '4', chord: 'C7', notes: [{ string: 2, fret: 5 }] }
            ]
          }
        ]
      }
    ]
  }

  const iGotRhythm: TechoFile = {
    schemaVersion: SCHEMA_VERSION,
    type: FILE_TYPE,
    id: 'techo_jazz_i_got_rhythm',
    title: 'I Got Rhythm（爵士标准曲）',
    author: 'George Gershwin',
    tags: ['jazz', 'standard', 'rhythm-changes'],
    notes: 'Rhythm Changes 鼻祖曲目，Bb 大调 I–VI–II–V 套路上的典型五声音阶切分旋律。',
    createdAt: timestamp,
    updatedAt: timestamp,
    defaults: {
      tuning: [...STANDARD_TUNING],
      capo: 0,
      bpm: 168,
      timeSignature: '4/4',
      key: 'Bb major'
    },
    licks: [
      {
        id: 'lick_i_got_rhythm_head',
        title: 'Rhythm Changes A 段五声主题（Bb 大调）',
        tags: ['melody', 'rhythm-changes'],
        notes: '5–8 品把位：几乎纯用 Bb 大调五声音阶贯穿高速 I–VI–II–V 和声。',
        bpm: 168,
        key: 'Bb major',
        scale: { root: 'Bb', name: 'major pentatonic' },
        fretWindow: { mode: 'auto' },
        measures: [
          {
            timeSignature: '4/4',
            beats: [
              { duration: '8', chord: 'Bbmaj7', notes: [{ string: 3, fret: 5 }] },
              { duration: '8', notes: [{ string: 3, fret: 7 }] },
              { duration: '4', notes: [{ string: 2, fret: 6 }] },
              { duration: '4', chord: 'G7', notes: [{ string: 2, fret: 8 }] },
              { duration: '4', notes: [{ string: 2, fret: 6 }] }
            ]
          },
          {
            beats: [
              { duration: '8', chord: 'Cm7', notes: [{ string: 2, fret: 8 }] },
              { duration: '8', notes: [{ string: 2, fret: 6 }] },
              { duration: '4', notes: [{ string: 3, fret: 7 }] },
              { duration: '4', chord: 'F7', notes: [{ string: 3, fret: 5 }] },
              { duration: '4', rest: true }
            ]
          },
          {
            beats: [
              { duration: '8', chord: 'Dm7', notes: [{ string: 3, fret: 5 }] },
              { duration: '8', notes: [{ string: 3, fret: 7 }] },
              { duration: '4', notes: [{ string: 2, fret: 6 }] },
              { duration: '4', chord: 'G7', notes: [{ string: 2, fret: 8 }] },
              { duration: '4', notes: [{ string: 1, fret: 6 }] }
            ]
          },
          {
            beats: [
              { duration: '8', triplet: true, chord: 'Cm7', notes: [{ string: 2, fret: 8 }] },
              { duration: '8', triplet: true, notes: [{ string: 2, fret: 6 }] },
              { duration: '8', triplet: true, notes: [{ string: 3, fret: 7 }] },
              { duration: '4', notes: [{ string: 3, fret: 5 }] },
              { duration: '4', chord: 'F7', notes: [{ string: 4, fret: 7, tech: ['vibrato'] }] },
              { duration: '4', rest: true }
            ]
          }
        ]
      }
    ]
  }

  const byeByeBlackbird: TechoFile = {
    schemaVersion: SCHEMA_VERSION,
    type: FILE_TYPE,
    id: 'techo_jazz_bye_bye_blackbird',
    title: 'Bye Bye Blackbird（爵士标准曲）',
    author: 'Ray Henderson',
    tags: ['jazz', 'standard', 'swing'],
    notes: '极简而富张力的 F 大调摇摆名曲，第 3 小节 Abdim7 上的半音下滑是全曲灵魂。',
    createdAt: timestamp,
    updatedAt: timestamp,
    defaults: {
      tuning: [...STANDARD_TUNING],
      capo: 0,
      bpm: 126,
      timeSignature: '4/4',
      key: 'F major'
    },
    licks: [
      {
        id: 'lick_bye_bye_blackbird_head',
        title: 'A 段经典三音动机与减和弦经过（F 大调）',
        tags: ['melody', 'swing'],
        notes: '4–8 品把位：观察第 3 小节 Abdim7 时 1 弦 4 品（Ab）如何在指板音阶外制造半音色彩。',
        bpm: 126,
        key: 'F major',
        scale: { root: 'F', name: 'major' },
        fretWindow: { mode: 'auto' },
        measures: [
          {
            timeSignature: '4/4',
            beats: [
              { duration: '4', chord: 'F6', notes: [{ string: 1, fret: 5 }] },
              { duration: '4', notes: [{ string: 1, fret: 5 }] },
              { duration: '8', notes: [{ string: 1, fret: 5 }] },
              { duration: '8', notes: [{ string: 2, fret: 8 }] },
              { duration: '4', notes: [{ string: 2, fret: 6 }] }
            ]
          },
          {
            beats: [
              { duration: '4', dotted: true, chord: 'Gm7', notes: [{ string: 2, fret: 8 }] },
              { duration: '8', notes: [{ string: 2, fret: 6 }] },
              { duration: '4', chord: 'Am7', notes: [{ string: 1, fret: 5 }] },
              { duration: '4', notes: [{ string: 2, fret: 8 }] }
            ]
          },
          {
            beats: [
              { duration: '2', chord: 'Abdim7', notes: [{ string: 1, fret: 4, tech: ['vibrato'] }] },
              { duration: '4', chord: 'Gm7', notes: [{ string: 2, fret: 8 }] },
              { duration: '4', notes: [{ string: 2, fret: 6 }] }
            ]
          },
          {
            beats: [
              { duration: '4', chord: 'C7', notes: [{ string: 2, fret: 5 }] },
              { duration: '4', notes: [{ string: 2, fret: 8 }] },
              { duration: '2', chord: 'F6', notes: [{ string: 2, fret: 6, tech: ['vibrato'] }] }
            ]
          }
        ]
      }
    ]
  }

  const takeFivePickup = () => [
    { duration: '8' as const, chord: 'Bbm7', notes: [{ string: 4, fret: 8 }] },
    { duration: '8' as const, notes: [{ string: 3, fret: 8 }] },
    { duration: '8' as const, notes: [{ string: 2, fret: 7 }] },
    { duration: '8' as const, notes: [{ string: 2, fret: 9 }] }
  ]

  const takeFiveMainBar = () => [
    { duration: '8' as const, chord: 'Ebm', notes: [{ string: 2, fret: 10, accidental: 'n' as const }] },
    { duration: '8' as const, notes: [{ string: 2, fret: 11 }] },
    { duration: '8' as const, notes: [{ string: 2, fret: 10, accidental: 'n' as const }] },
    { duration: '8' as const, notes: [{ string: 2, fret: 9, accidental: 'b' as const }] },
    { duration: '4' as const, notes: [{ string: 2, fret: 7 }] },
    { duration: '4' as const, chord: 'Bbm7', notes: [{ string: 4, fret: 8 }] },
    { duration: '4' as const, notes: [{ string: 3, fret: 6 }] }
  ]

  const takeFiveHighAnswer = () => [
    { duration: '2' as const, dotted: true, chord: 'Ebm', notes: [{ string: 3, fret: 8 }] },
    { duration: '16' as const, chord: 'Bbm7', notes: [{ string: 2, fret: 6, tech: ['hammer-on' as const] }] },
    { duration: '16' as const, notes: [{ string: 2, fret: 7, tech: ['pull-off' as const] }] },
    { duration: '16' as const, notes: [{ string: 2, fret: 6 }] },
    { duration: '16' as const, notes: [{ string: 3, fret: 8 }] },
    { duration: '4' as const, notes: [{ string: 3, fret: 6 }] }
  ]

  const takeFiveLowAnswer = () => [
    { duration: '2' as const, dotted: true, chord: 'Ebm', notes: [{ string: 3, fret: 8 }] },
    { duration: '16' as const, chord: 'Bbm7', notes: [{ string: 3, fret: 6, tech: ['hammer-on' as const] }] },
    { duration: '16' as const, notes: [{ string: 3, fret: 8, tech: ['pull-off' as const] }] },
    { duration: '16' as const, notes: [{ string: 3, fret: 6 }] },
    { duration: '16' as const, notes: [{ string: 4, fret: 8 }] },
    { duration: '4' as const, notes: [{ string: 4, fret: 6 }] }
  ]

  const takeFiveTurnaroundBar = () => [
    { duration: '2' as const, dotted: true, chord: 'Ebm', notes: [{ string: 4, fret: 8 }] },
    ...takeFivePickup()
  ]

  const takeFiveA7Bar = () => [
    { duration: '2' as const, dotted: true, chord: 'Ebm', notes: [{ string: 4, fret: 8 }] },
    { duration: '16' as const, chord: 'Bbm7', notes: [{ string: 2, fret: 6, tech: ['hammer-on' as const] }] },
    { duration: '16' as const, notes: [{ string: 2, fret: 7, tech: ['pull-off' as const] }] },
    { duration: '16' as const, notes: [{ string: 2, fret: 6 }] },
    { duration: '16' as const, notes: [{ string: 3, fret: 8 }] },
    { duration: '4' as const, notes: [{ string: 3, fret: 6 }] }
  ]

  const takeFiveEndBar = () => [
    { duration: '2' as const, dotted: true, chord: 'Ebm', notes: [{ string: 3, fret: 8, tech: ['vibrato' as const] }] },
    { duration: '2' as const, rest: true }
  ]

  const takeFiveBridgeCbBar = () => [
    { duration: '8' as const, chord: 'Cbmaj7', notes: [{ string: 1, fret: 11 }] },
    { duration: '4' as const, notes: [{ string: 1, fret: 14 }] },
    { duration: '8' as const, notes: [{ string: 1, fret: 11 }] },
    { duration: '4' as const, notes: [{ string: 2, fret: 12 }] },
    { duration: '8' as const, notes: [{ string: 3, fret: 13 }] },
    { duration: '8' as const, notes: [{ string: 2, fret: 11 }] },
    { duration: '8' as const, notes: [{ string: 2, fret: 12 }] },
    { duration: '8' as const, notes: [{ string: 2, fret: 13, accidental: 'n' as const }] }
  ]

  const takeFiveBridgeBbmBar = () => [
    { duration: '8' as const, chord: 'Bbm7', notes: [{ string: 2, fret: 14 }] },
    { duration: '4' as const, notes: [{ string: 1, fret: 13 }] },
    { duration: '8' as const, notes: [{ string: 2, fret: 14 }] },
    { duration: '4' as const, notes: [{ string: 2, fret: 11 }] },
    { duration: '8' as const, notes: [{ string: 3, fret: 11 }] },
    { duration: '8' as const, notes: [{ string: 2, fret: 9 }] },
    { duration: '8' as const, notes: [{ string: 2, fret: 10, accidental: 'n' as const }] },
    { duration: '8' as const, notes: [{ string: 2, fret: 11 }] }
  ]

  const takeFive: TechoFile = {
    schemaVersion: SCHEMA_VERSION,
    type: FILE_TYPE,
    id: 'techo_jazz_take_five',
    title: 'Take Five（完整主题）',
    author: 'Paul Desmond',
    tags: ['jazz', 'standard', '5/4', 'eb-minor'],
    notes: "依据《The Real Book Sixth Edition Vol. 1》第 397 页逐音录入：5/4 拍 Eb 小调完整 A–B–A' 主题旋律、原谱和弦与 Cell 分段。",
    createdAt: timestamp,
    updatedAt: timestamp,
    defaults: {
      tuning: [...STANDARD_TUNING],
      capo: 0,
      bpm: 166,
      timeSignature: '5/4',
      key: 'Eb minor'
    },
    licks: [
      {
        id: 'lick_take_five_full_head',
        title: "完整主题旋律（A–B–A' · 5/4 拍 · Eb 小调）",
        tags: ['melody', '5/4', 'aba'],
        notes: "严格对照 Real Book 第 6 版 p.397 逐音录入（音乐会原调音高）：A/A' 段在 6–11 品演奏 Ebm ↔ Bbm7 律动与十六分装饰句；B 段在 8–14 品演奏 Cbmaj7 → Bbm7 → Abm7 → Gbmaj7 与 Fm7 → Bbm7 过渡。",
        bpm: 166,
        timeSignature: '5/4',
        key: 'Eb minor',
        scale: { root: 'Eb', name: 'minor pentatonic' },
        fretWindow: { mode: 'auto' },
        cells: [
          {
            id: 'cell_take5_intro',
            label: 'Intro 拾音',
            color: 'amber',
            start: { measure: 0, beat: 1 },
            end: { measure: 0, beat: 4 }
          },
          {
            id: 'cell_take5_a',
            label: 'A 段主题',
            color: 'terracotta',
            start: { measure: 1, beat: 0 },
            end: { measure: 8, beat: 0 }
          },
          {
            id: 'cell_take5_b1',
            label: 'B 段前半 (Cb–Gb)',
            color: 'cobalt',
            start: { measure: 9, beat: 0 },
            end: { measure: 12, beat: 8 }
          },
          {
            id: 'cell_take5_b2',
            label: 'B 段后半 (Cb–Fm7)',
            color: 'plum',
            start: { measure: 13, beat: 0 },
            end: { measure: 16, beat: 0 }
          },
          {
            id: 'cell_take5_a2',
            label: "A' 再现收束",
            color: 'emerald',
            start: { measure: 16, beat: 1 },
            end: { measure: 24, beat: 0 }
          }
        ],
        measures: [
          // M0: Intro pickup bar (3 beats rest + 2 beats pickup)
          {
            timeSignature: '5/4',
            beats: [
              { duration: '2', dotted: true, chord: 'Ebm', rest: true },
              ...takeFivePickup()
            ]
          },
          // M1: A1
          { beats: takeFiveMainBar() },
          // M2: A2
          { beats: takeFiveHighAnswer() },
          // M3: A3
          { beats: takeFiveLowAnswer() },
          // M4: A4
          { beats: takeFiveTurnaroundBar() },
          // M5: A5
          { beats: takeFiveMainBar() },
          // M6: A6
          { beats: takeFiveLowAnswer() },
          // M7: A7
          { beats: takeFiveA7Bar() },
          // M8: A8
          { beats: takeFiveEndBar() },
          // M9: Bridge 1 (Cbmaj7)
          { beats: takeFiveBridgeCbBar() },
          // M10: Bridge 2 (Bbm7)
          { beats: takeFiveBridgeBbmBar() },
          // M11: Bridge 3 (Abm7)
          {
            beats: [
              { duration: '8', chord: 'Abm7', notes: [{ string: 2, fret: 12 }] },
              { duration: '4', notes: [{ string: 1, fret: 11 }] },
              { duration: '8', notes: [{ string: 2, fret: 12 }] },
              { duration: '4', notes: [{ string: 2, fret: 9, accidental: 'b' }] },
              { duration: '8', notes: [{ string: 3, fret: 10 }] },
              { duration: '8', notes: [{ string: 3, fret: 11 }] },
              { duration: '8', notes: [{ string: 2, fret: 9 }] },
              { duration: '8', notes: [{ string: 2, fret: 10, accidental: 'n' }] }
            ]
          },
          // M12: Bridge 4 (Gbmaj7)
          {
            beats: [
              { duration: '8', chord: 'Gbmaj7', notes: [{ string: 2, fret: 11 }] },
              { duration: '8', notes: [{ string: 2, fret: 10, accidental: 'n' }] },
              { duration: '8', notes: [{ string: 2, fret: 11 }] },
              { duration: '8', notes: [{ string: 2, fret: 12 }] },
              { duration: '4', notes: [{ string: 1, fret: 9 }] },
              { duration: '8', notes: [{ string: 1, fret: 9 }] },
              { duration: '8', notes: [{ string: 1, fret: 8, accidental: 'n' }] },
              { duration: '8', notes: [{ string: 1, fret: 9 }] },
              { duration: '8', notes: [{ string: 1, fret: 10, accidental: 'n' }] }
            ]
          },
          // M13: Bridge 5 (Cbmaj7)
          { beats: takeFiveBridgeCbBar() },
          // M14: Bridge 6 (Bbm7)
          { beats: takeFiveBridgeBbmBar() },
          // M15: Bridge 7 (Abm7)
          {
            beats: [
              { duration: '8', chord: 'Abm7', notes: [{ string: 2, fret: 12 }] },
              { duration: '4', notes: [{ string: 1, fret: 11 }] },
              { duration: '8', notes: [{ string: 2, fret: 12 }] },
              { duration: '4', notes: [{ string: 2, fret: 9, accidental: 'b' }] },
              { duration: '8', notes: [{ string: 3, fret: 10 }] },
              { duration: '8', notes: [{ string: 2, fret: 9 }] },
              { duration: '8', notes: [{ string: 2, fret: 12 }] },
              { duration: '8', notes: [{ string: 2, fret: 11 }] }
            ]
          },
          // M16: Bridge 8 (Fm7 -> Bbm7 pickup)
          {
            beats: [
              { duration: '2', dotted: true, chord: 'Fm7', notes: [{ string: 2, fret: 12 }] },
              ...takeFivePickup()
            ]
          },
          // M17: A'1
          { beats: takeFiveMainBar() },
          // M18: A'2
          { beats: takeFiveHighAnswer() },
          // M19: A'3
          { beats: takeFiveLowAnswer() },
          // M20: A'4
          { beats: takeFiveTurnaroundBar() },
          // M21: A'5
          { beats: takeFiveMainBar() },
          // M22: A'6
          { beats: takeFiveLowAnswer() },
          // M23: A'7
          { beats: takeFiveA7Bar() },
          // M24: A'8 Final Resolution
          { beats: takeFiveEndBar() }
        ]
      }
    ]
  }

  return [
    { fileName: `body-and-soul${TECHO_FILE_EXTENSION}`, techo: bodyAndSoul },
    { fileName: `honeysuckle-rose${TECHO_FILE_EXTENSION}`, techo: honeysuckleRose },
    { fileName: `georgia-on-my-mind${TECHO_FILE_EXTENSION}`, techo: georgiaOnMyMind },
    { fileName: `i-got-rhythm${TECHO_FILE_EXTENSION}`, techo: iGotRhythm },
    { fileName: `bye-bye-blackbird${TECHO_FILE_EXTENSION}`, techo: byeByeBlackbird },
    { fileName: `take-five${TECHO_FILE_EXTENSION}`, techo: takeFive }
  ]
}
