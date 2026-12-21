import { create } from 'zustand'
import { buildPlaybackTimeline } from '@core/audio'
import type { MeasureRange } from '@core/music'
import type { EffectiveLickSettings, Lick } from '@core/schema'
import { audioEngine } from '@renderer/services/audioEngine'
import {
  DEFAULT_GUITAR_TONE,
  isToneLoaded,
  type GuitarToneId
} from '@renderer/services/soundfontLoader'

export type SpeedRatio = 0.5 | 0.75 | 1
export type PlaybackTrackMode = 'melody' | 'chords' | 'both'

interface PlaybackState {
  isPlaying: boolean
  isLoadingTone: boolean
  guitarTone: GuitarToneId
  speedRatio: SpeedRatio
  trackMode: PlaybackTrackMode
  loopEnabled: boolean
  loopRange: MeasureRange | null
  metronomeEnabled: boolean
  countInEnabled: boolean
  activePlayBeat: { measureIndex: number; beatIndex: number } | null
  activePlayPositions: Array<{ string: number; fret: number; midi: number }>
  countInBeat: number | null

  startPlayback: (lick: Lick, effective: EffectiveLickSettings) => void
  stopPlayback: () => void
  togglePlayback: (lick: Lick, effective: EffectiveLickSettings) => void
  setGuitarTone: (tone: GuitarToneId) => void
  preloadGuitarTone: () => void
  setSpeedRatio: (ratio: SpeedRatio) => void
  setTrackMode: (trackMode: PlaybackTrackMode) => void
  toggleLoop: () => void
  setLoopRange: (range: MeasureRange | null) => void
  toggleMetronome: () => void
  toggleCountIn: () => void
  previewNote: (midi: number) => void
}

export const usePlaybackStore = create<PlaybackState>((set, get) => ({
  isPlaying: false,
  isLoadingTone: false,
  guitarTone: DEFAULT_GUITAR_TONE,
  speedRatio: 1,
  trackMode: 'melody',
  loopEnabled: true,
  loopRange: null,
  metronomeEnabled: false,
  countInEnabled: false,
  activePlayBeat: null,
  activePlayPositions: [],
  countInBeat: null,

  startPlayback: (lick, effective) => {
    const {
      guitarTone,
      speedRatio,
      trackMode,
      loopEnabled,
      loopRange,
      metronomeEnabled,
      countInEnabled
    } = get()
    audioEngine.setTone(guitarTone)

    const timeline = buildPlaybackTimeline(lick, effective, {
      speedRatio,
      loopRange,
      countIn: countInEnabled
    })

    if (timeline.loopDurationSec <= 0) {
      return
    }

    set({
      isPlaying: true,
      activePlayBeat: null,
      activePlayPositions: [],
      countInBeat: null
    })

    void audioEngine
      .play(timeline, {
        loop: loopEnabled,
        metronome: metronomeEnabled,
        playMelody: trackMode !== 'chords',
        playChords: trackMode !== 'melody',
        onLoadingChange: (isLoadingTone) => set({ isLoadingTone }),
        onBeatChange: (beat, positions) => {
          set({
            activePlayBeat: beat,
            activePlayPositions: positions
          })
        },
        onCountIn: (countInBeat) => {
          set({ countInBeat })
        },
        onEnded: () => {
          set({
            isPlaying: false,
            isLoadingTone: false,
            activePlayBeat: null,
            activePlayPositions: [],
            countInBeat: null
          })
        }
      })
      .catch(() => {
        set({
          isPlaying: false,
          isLoadingTone: false,
          activePlayBeat: null,
          activePlayPositions: [],
          countInBeat: null
        })
      })
  },

  stopPlayback: () => {
    audioEngine.stop()
    set({
      isPlaying: false,
      isLoadingTone: false,
      activePlayBeat: null,
      activePlayPositions: [],
      countInBeat: null
    })
  },

  togglePlayback: (lick, effective) => {
    if (get().isPlaying) {
      get().stopPlayback()
    } else {
      get().startPlayback(lick, effective)
    }
  },

  setGuitarTone: (guitarTone) => {
    audioEngine.setTone(guitarTone)
    set({ guitarTone })
    get().preloadGuitarTone()
  },

  preloadGuitarTone: () => {
    const tone = get().guitarTone
    audioEngine.setTone(tone)
    if (isToneLoaded(tone)) {
      return
    }
    set({ isLoadingTone: true })
    void audioEngine
      .preloadTone(tone)
      .catch(() => {
        // swallow preload errors so UI remains responsive; play/preview will retry on demand
      })
      .finally(() => {
        if (get().guitarTone === tone) {
          set({ isLoadingTone: false })
        }
      })
  },

  setSpeedRatio: (speedRatio) => set({ speedRatio }),
  setTrackMode: (trackMode) => set({ trackMode }),
  toggleLoop: () => set((s) => ({ loopEnabled: !s.loopEnabled })),
  setLoopRange: (loopRange) => set({ loopRange }),
  toggleMetronome: () => set((s) => ({ metronomeEnabled: !s.metronomeEnabled })),
  toggleCountIn: () => set((s) => ({ countInEnabled: !s.countInEnabled })),
  previewNote: (midi) => {
    audioEngine.setTone(get().guitarTone)
    void audioEngine.previewPluck(midi)
  }
}))
