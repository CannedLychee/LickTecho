import type {
  MetronomeTick,
  PlaybackChordEvent,
  PlaybackNoteEvent,
  PlaybackTimeline
} from '@core/audio'
import type { NoteTech } from '@core/schema'
import {
  DEFAULT_GUITAR_TONE,
  isToneLoaded,
  loadGuitarSampleBank,
  resolveSampleBuffer,
  type DecodedSampleBank,
  type GuitarToneId
} from './soundfontLoader'

export interface PlayCallbacks {
  onBeatChange: (
    beat: { measureIndex: number; beatIndex: number } | null,
    positions: Array<{ string: number; fret: number; midi: number }>
  ) => void
  onCountIn: (beatNumber: number | null) => void
  onEnded: () => void
  onLoadingChange?: (loading: boolean) => void
}

export interface PlayOptions extends PlayCallbacks {
  loop: boolean
  metronome: boolean
  playMelody?: boolean
  playChords?: boolean
}

interface ActiveVoice {
  source: AudioBufferSourceNode
  chokeGain: GainNode
  endTime: number
  lfo?: OscillatorNode
}

const LOOKAHEAD_SEC = 0.35
const SCHEDULER_INTERVAL_MS = 20

function createRoomImpulseResponse(ctx: AudioContext, durationSec = 1.05): AudioBuffer {
  const sampleRate = ctx.sampleRate
  const length = Math.max(1, Math.floor(sampleRate * durationSec))
  const impulse = ctx.createBuffer(2, length, sampleRate)

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch)
    let lp = 0
    for (let i = 0; i < length; i++) {
      const decay = Math.pow(1 - i / length, 2.8)
      const white = Math.random() * 2 - 1
      // Gentle one-pole lowpass so room tail feels warm like wood rather than metallic fizz
      lp = 0.35 * white + 0.65 * lp
      data[i] = lp * decay * 0.42
    }
  }

  return impulse
}

class GuitarAudioEngine {
  private ctx: AudioContext | null = null
  private melodyBus: GainNode | null = null
  private chordBus: GainNode | null = null
  private chordFilter: BiquadFilterNode | null = null
  private dryBus: GainNode | null = null
  private reverbSend: GainNode | null = null
  private convolver: ConvolverNode | null = null
  private compressor: DynamicsCompressorNode | null = null
  private masterGain: GainNode | null = null

  private currentTone: GuitarToneId = DEFAULT_GUITAR_TONE
  private activeSources = new Set<AudioScheduledSourceNode>()
  private activeStringVoices = new Map<number, ActiveVoice>()
  private activeChordVoices: ActiveVoice[] = []

  private schedulerTimer: ReturnType<typeof setInterval> | null = null
  private rafId: number | null = null
  private sessionId = 0

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext
      this.ctx = new AudioCtx()

      this.melodyBus = this.ctx.createGain()
      this.melodyBus.gain.value = 0.95

      this.chordFilter = this.ctx.createBiquadFilter()
      this.chordFilter.type = 'lowpass'
      this.chordFilter.frequency.value = 3600
      this.chordFilter.Q.value = 0.5

      this.chordBus = this.ctx.createGain()
      this.chordBus.gain.value = 0.68

      this.dryBus = this.ctx.createGain()
      this.dryBus.gain.value = 0.9

      this.reverbSend = this.ctx.createGain()
      this.reverbSend.gain.value = 0.14

      this.convolver = this.ctx.createConvolver()
      this.convolver.buffer = createRoomImpulseResponse(this.ctx, 1.05)

      this.compressor = this.ctx.createDynamicsCompressor()
      this.compressor.threshold.value = -14
      this.compressor.knee.value = 16
      this.compressor.ratio.value = 3
      this.compressor.attack.value = 0.004
      this.compressor.release.value = 0.16

      this.masterGain = this.ctx.createGain()
      this.masterGain.gain.value = 0.88

      this.chordBus.connect(this.chordFilter)
      this.chordFilter.connect(this.dryBus)
      this.chordFilter.connect(this.reverbSend)

      this.melodyBus.connect(this.dryBus)
      this.melodyBus.connect(this.reverbSend)

      this.reverbSend.connect(this.convolver)
      this.dryBus.connect(this.compressor)
      this.convolver.connect(this.compressor)
      this.compressor.connect(this.masterGain)
      this.masterGain.connect(this.ctx.destination)
    }

    return this.ctx
  }

  private async ensureReady(): Promise<AudioContext> {
    const ctx = this.ensureContext()
    if (ctx.state !== 'running') {
      await ctx.resume()
    }
    return ctx
  }

  getTone(): GuitarToneId {
    return this.currentTone
  }

  setTone(toneId: GuitarToneId): void {
    this.currentTone = toneId
  }

  async preloadTone(toneId?: GuitarToneId): Promise<void> {
    const target = toneId ?? this.currentTone
    const ctx = this.ensureContext()
    await loadGuitarSampleBank(ctx, target)
  }

  private chokeVoice(voice: ActiveVoice, atTime: number, tauSec: number, stopOffsetSec: number): void {
    try {
      voice.chokeGain.gain.setTargetAtTime(0.0001, atTime, tauSec)
      voice.source.stop(atTime + stopOffsetSec)
      voice.lfo?.stop(atTime + stopOffsetSec)
    } catch {
      // ignore already stopped sources
    }
  }

  private scheduleNote(
    ctx: AudioContext,
    bank: DecodedSampleBank,
    midi: number,
    startTime: number,
    durationSec: number,
    options?: {
      stringNum?: number
      tech?: NoteTech[]
      isMuted?: boolean
      gainScale?: number
    }
  ): void {
    if (!this.melodyBus) return

    const resolved = resolveSampleBuffer(bank, midi)
    if (!resolved) return

    const safeStart = Math.max(ctx.currentTime + 0.004, startTime)
    const tech = options?.tech
    const isMuted = options?.isMuted ?? false
    const isPalmMute = !isMuted && (tech?.includes('palm-mute') ?? false)
    const isLegato = !isMuted && ((tech?.includes('hammer-on') ?? false) || (tech?.includes('pull-off') ?? false))
    const stringNum = options?.stringNum
    const baseGain = options?.gainScale ?? 0.62

    // Choke previous ringing note on the same guitar string cleanly via separate chokeGain
    if (stringNum !== undefined && stringNum >= 1) {
      const prevVoice = this.activeStringVoices.get(stringNum)
      if (prevVoice && prevVoice.endTime > safeStart) {
        this.chokeVoice(prevVoice, safeStart, 0.004, 0.03)
      }
    }

    const source = ctx.createBufferSource()
    source.buffer = resolved.buffer
    source.playbackRate.value = resolved.playbackRate

    const envGain = ctx.createGain()
    const chokeGain = ctx.createGain()
    chokeGain.gain.setValueAtTime(1, safeStart)

    let sustainDur: number
    let releaseSec: number
    let attackSec: number
    let peakLevel: number

    if (isMuted) {
      sustainDur = 0.045
      releaseSec = 0.035
      attackSec = 0.002
      peakLevel = baseGain * 0.65
    } else if (isPalmMute) {
      sustainDur = Math.min(durationSec, 0.16)
      releaseSec = 0.06
      attackSec = 0.003
      peakLevel = baseGain * 0.88
    } else if (isLegato) {
      sustainDur = durationSec
      releaseSec = Math.min(0.32, Math.max(0.11, durationSec * 0.45))
      attackSec = 0.008
      peakLevel = baseGain * 0.86
    } else {
      sustainDur = durationSec
      releaseSec = Math.min(0.32, Math.max(0.11, durationSec * 0.45))
      attackSec = 0.003
      peakLevel = baseGain
    }

    const noteEnd = safeStart + sustainDur + releaseSec

    envGain.gain.setValueAtTime(0.001, safeStart)
    envGain.gain.linearRampToValueAtTime(peakLevel, safeStart + attackSec)
    if (sustainDur > attackSec) {
      envGain.gain.setValueAtTime(peakLevel, safeStart + sustainDur)
    }
    envGain.gain.linearRampToValueAtTime(0.0001, noteEnd)

    // Pitch articulations (slide, bend, vibrato) using source.detune in cents
    const hasSlideUp = !isMuted && (tech?.includes('slide-up') ?? false)
    const hasSlideDown = !isMuted && (tech?.includes('slide-down') ?? false)
    const bendSemi = !isMuted
      ? tech?.includes('bend-full')
        ? 2
        : tech?.includes('bend-half')
          ? 1
          : 0
      : 0

    if (hasSlideUp || hasSlideDown) {
      const startCents = hasSlideUp ? -200 : 200
      source.detune.setValueAtTime(startCents, safeStart)
      source.detune.linearRampToValueAtTime(0, safeStart + Math.min(0.065, durationSec * 0.4))
    }

    if (bendSemi > 0) {
      const bendStart = hasSlideUp || hasSlideDown ? safeStart + Math.min(0.065, durationSec * 0.4) : safeStart
      const bendEnd = safeStart + Math.min(0.26, Math.max(0.08, durationSec * 0.45))
      if (!hasSlideUp && !hasSlideDown) {
        source.detune.setValueAtTime(0, bendStart)
      }
      source.detune.linearRampToValueAtTime(bendSemi * 100, Math.max(bendStart + 0.02, bendEnd))
    }

    let lfo: OscillatorNode | undefined
    if (tech?.includes('vibrato') && !isMuted && durationSec >= 0.25) {
      lfo = ctx.createOscillator()
      const lfoGain = ctx.createGain()
      lfo.frequency.value = 5.2
      lfoGain.gain.value = 12
      lfo.connect(lfoGain)
      lfoGain.connect(source.detune)
      lfo.start(safeStart + 0.08)
      lfo.stop(noteEnd + 0.02)
      this.activeSources.add(lfo)
      lfo.onended = () => {
        if (lfo) this.activeSources.delete(lfo)
      }
    }

    source.connect(envGain)
    envGain.connect(chokeGain)

    if (isMuted || isPalmMute) {
      const muteFilter = ctx.createBiquadFilter()
      muteFilter.type = 'lowpass'
      muteFilter.frequency.value = isMuted ? 950 : 1450
      muteFilter.Q.value = isMuted ? 0.7 : 0.8
      chokeGain.connect(muteFilter)
      muteFilter.connect(this.melodyBus)
    } else if (isLegato) {
      const legatoFilter = ctx.createBiquadFilter()
      legatoFilter.type = 'lowpass'
      legatoFilter.frequency.value = 2800
      legatoFilter.Q.value = 0.5
      chokeGain.connect(legatoFilter)
      legatoFilter.connect(this.melodyBus)
    } else {
      chokeGain.connect(this.melodyBus)
    }

    const voice: ActiveVoice = { source, chokeGain, endTime: noteEnd, lfo }
    if (stringNum !== undefined && stringNum >= 1) {
      this.activeStringVoices.set(stringNum, voice)
    }

    this.activeSources.add(source)
    source.onended = () => {
      this.activeSources.delete(source)
      if (stringNum !== undefined && this.activeStringVoices.get(stringNum) === voice) {
        this.activeStringVoices.delete(stringNum)
      }
    }

    source.start(safeStart)
    source.stop(noteEnd + 0.03)
  }

  private scheduleChord(
    ctx: AudioContext,
    bank: DecodedSampleBank,
    ev: PlaybackChordEvent,
    startTime: number,
    soloBacking: boolean
  ): void {
    if (!this.chordBus || ev.midis.length === 0) return

    const safeStart = Math.max(ctx.currentTime + 0.004, startTime)

    // Choke previous ringing chord voicing smoothly so harmony transitions stay crisp
    if (this.activeChordVoices.length > 0) {
      for (const prev of this.activeChordVoices) {
        if (prev.endTime > safeStart) {
          this.chokeVoice(prev, safeStart, 0.007, 0.04)
        }
      }
      this.activeChordVoices = []
    }

    const baseLevel = (soloBacking ? 0.42 : 0.28) * (ev.isChordChange ? 1 : 0.8)
    const perVoiceGain = baseLevel / Math.pow(Math.max(1, ev.midis.length), 0.55)
    const releaseSec = Math.min(0.35, Math.max(0.14, ev.durationSec * 0.3))
    const newVoices: ActiveVoice[] = []

    ev.midis.forEach((midi, idx) => {
      const resolved = resolveSampleBuffer(bank, midi)
      if (!resolved) return

      const voiceStart = safeStart + idx * 0.016
      const voiceHoldEnd = Math.max(voiceStart + 0.08, safeStart + ev.durationSec)
      const voiceEnd = voiceHoldEnd + releaseSec

      const source = ctx.createBufferSource()
      source.buffer = resolved.buffer
      source.playbackRate.value = resolved.playbackRate

      const envGain = ctx.createGain()
      const chokeGain = ctx.createGain()
      chokeGain.gain.setValueAtTime(1, voiceStart)

      envGain.gain.setValueAtTime(0.001, voiceStart)
      envGain.gain.linearRampToValueAtTime(perVoiceGain, voiceStart + 0.006)
      envGain.gain.setValueAtTime(perVoiceGain, voiceHoldEnd)
      envGain.gain.linearRampToValueAtTime(0.0001, voiceEnd)

      source.connect(envGain)
      envGain.connect(chokeGain)
      chokeGain.connect(this.chordBus!)

      const voice: ActiveVoice = { source, chokeGain, endTime: voiceEnd }
      newVoices.push(voice)
      this.activeSources.add(source)

      source.onended = () => {
        this.activeSources.delete(source)
        const pos = this.activeChordVoices.indexOf(voice)
        if (pos !== -1) {
          this.activeChordVoices.splice(pos, 1)
        }
      }

      source.start(voiceStart)
      source.stop(voiceEnd + 0.03)
    })

    this.activeChordVoices = newVoices
  }

  private scheduleMetronomeTick(ctx: AudioContext, tick: MetronomeTick, time: number): void {
    if (!this.masterGain) return
    const safeTime = Math.max(ctx.currentTime + 0.004, time)

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = tick.isCountIn ? 'triangle' : 'sine'
    osc.frequency.setValueAtTime(tick.isDownbeat ? 1120 : 780, safeTime)

    gain.gain.setValueAtTime(tick.isDownbeat ? 0.2 : 0.12, safeTime)
    gain.gain.exponentialRampToValueAtTime(0.001, safeTime + 0.032)

    osc.connect(gain)
    gain.connect(this.masterGain)

    this.activeSources.add(osc)
    osc.onended = () => {
      this.activeSources.delete(osc)
    }

    osc.start(safeTime)
    osc.stop(safeTime + 0.036)
  }

  /**
   * 试听单个音符（用于预览模式点击音符时的即时声音反馈）。
   */
  async previewPluck(midi: number): Promise<void> {
    const tone = this.currentTone
    const ctx = await this.ensureReady()
    const bank = await loadGuitarSampleBank(ctx, tone)
    this.scheduleNote(ctx, bank, midi, ctx.currentTime + 0.006, 0.95, {
      gainScale: 0.56
    })
  }

  stop(): void {
    this.sessionId++
    if (this.schedulerTimer !== null) {
      clearInterval(this.schedulerTimer)
      this.schedulerTimer = null
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }

    this.activeStringVoices.clear()
    this.activeChordVoices = []

    for (const src of Array.from(this.activeSources)) {
      try {
        src.stop()
      } catch {
        // already stopped
      }
    }
    this.activeSources.clear()
  }

  async play(timeline: PlaybackTimeline, options: PlayOptions): Promise<void> {
    this.stop()

    if (timeline.loopDurationSec <= 0) {
      options.onEnded()
      return
    }

    const playMelody = options.playMelody ?? true
    const playChords = options.playChords ?? false
    const mySession = this.sessionId
    const tone = this.currentTone
    const needsLoadFeedback = !isToneLoaded(tone)

    if (needsLoadFeedback) {
      options.onLoadingChange?.(true)
    }

    let ctx: AudioContext
    let bank: DecodedSampleBank
    try {
      ctx = await this.ensureReady()
      if (mySession !== this.sessionId) return

      bank = await loadGuitarSampleBank(ctx, tone)
      if (mySession !== this.sessionId) return
    } catch (err) {
      if (needsLoadFeedback) {
        options.onLoadingChange?.(false)
      }
      if (mySession === this.sessionId) {
        options.onEnded()
      }
      throw err
    }

    if (needsLoadFeedback) {
      options.onLoadingChange?.(false)
    }

    const startWallTime = ctx.currentTime + 0.08
    const contentOrigin0 = startWallTime + timeline.countInSec

    let nextCountInIdx = 0
    let loopIteration = 0
    let nextNoteIdx = 0
    let nextChordIdx = 0
    let nextTickIdx = 0

    const scheduleAhead = (): void => {
      if (mySession !== this.sessionId) return
      const horizon = ctx.currentTime + LOOKAHEAD_SEC

      // 1. Count-in ticks
      while (nextCountInIdx < timeline.countInTicks.length) {
        const tick = timeline.countInTicks[nextCountInIdx]
        const absTime = startWallTime + tick.timeSec
        if (absTime > horizon) break
        this.scheduleMetronomeTick(ctx, tick, absTime)
        nextCountInIdx++
      }

      // 2. Loopable notes, chord accompaniment, and metronome ticks
      while (true) {
        const loopOrigin = contentOrigin0 + loopIteration * timeline.loopDurationSec
        if (loopOrigin > horizon) break

        if (playMelody) {
          while (nextNoteIdx < timeline.notes.length) {
            const ev: PlaybackNoteEvent = timeline.notes[nextNoteIdx]
            const absTime = loopOrigin + ev.startSec
            if (absTime > horizon) break
            this.scheduleNote(ctx, bank, ev.midi, absTime, ev.durationSec, {
              stringNum: ev.string,
              tech: ev.tech,
              isMuted: ev.isMuted
            })
            nextNoteIdx++
          }
        } else {
          nextNoteIdx = timeline.notes.length
        }

        if (playChords) {
          while (nextChordIdx < timeline.chords.length) {
            const ev: PlaybackChordEvent = timeline.chords[nextChordIdx]
            const absTime = loopOrigin + ev.startSec
            if (absTime > horizon) break
            this.scheduleChord(ctx, bank, ev, absTime, !playMelody)
            nextChordIdx++
          }
        } else {
          nextChordIdx = timeline.chords.length
        }

        if (options.metronome) {
          while (nextTickIdx < timeline.loopTicks.length) {
            const tick = timeline.loopTicks[nextTickIdx]
            const absTime = loopOrigin + tick.timeSec
            if (absTime > horizon) break
            this.scheduleMetronomeTick(ctx, tick, absTime)
            nextTickIdx++
          }
        } else {
          nextTickIdx = timeline.loopTicks.length
        }

        const loopEnd = loopOrigin + timeline.loopDurationSec
        if (
          nextNoteIdx >= timeline.notes.length &&
          nextChordIdx >= timeline.chords.length &&
          nextTickIdx >= timeline.loopTicks.length
        ) {
          if (options.loop && loopEnd <= horizon) {
            loopIteration++
            nextNoteIdx = 0
            nextChordIdx = 0
            nextTickIdx = 0
            continue
          }
        }
        break
      }
    }

    scheduleAhead()
    this.schedulerTimer = setInterval(scheduleAhead, SCHEDULER_INTERVAL_MS)

    let lastBeatKey = ''
    let lastCountIn: number | null = null

    const tickVisual = (): void => {
      if (mySession !== this.sessionId) return
      const now = ctx.currentTime

      if (now < contentOrigin0) {
        const relCount = now - startWallTime
        let curCount: number | null = null
        for (const t of timeline.countInTicks) {
          if (relCount >= t.timeSec) {
            curCount = t.beatNumber
          }
        }
        if (curCount !== lastCountIn) {
          lastCountIn = curCount
          options.onCountIn(curCount)
        }
        this.rafId = requestAnimationFrame(tickVisual)
        return
      }

      if (lastCountIn !== null) {
        lastCountIn = null
        options.onCountIn(null)
      }

      const elapsed = now - contentOrigin0
      if (!options.loop && elapsed >= timeline.loopDurationSec) {
        this.stop()
        options.onBeatChange(null, [])
        options.onEnded()
        return
      }

      const posInLoop = options.loop
        ? elapsed % timeline.loopDurationSec
        : Math.min(elapsed, timeline.loopDurationSec)

      let activeCursor = timeline.beatCursors[0] ?? null
      for (const bc of timeline.beatCursors) {
        if (posInLoop >= bc.startSec && posInLoop < bc.endSec) {
          activeCursor = bc
          break
        }
      }

      if (activeCursor) {
        const key = `${activeCursor.measureIndex}:${activeCursor.beatIndex}`
        if (key !== lastBeatKey) {
          lastBeatKey = key
          options.onBeatChange(
            {
              measureIndex: activeCursor.measureIndex,
              beatIndex: activeCursor.beatIndex
            },
            playMelody ? activeCursor.positions : []
          )
        }
      }

      this.rafId = requestAnimationFrame(tickVisual)
    }

    this.rafId = requestAnimationFrame(tickVisual)
  }
}

export const audioEngine = new GuitarAudioEngine()
