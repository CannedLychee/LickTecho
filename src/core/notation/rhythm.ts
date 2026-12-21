import type { Beat, NoteDuration } from '@core/schema'

const DURATION_QUARTERS: Record<NoteDuration, number> = {
  '1': 4,
  '2': 2,
  '4': 1,
  '8': 0.5,
  '16': 0.25,
  '32': 0.125
}

const DURATION_LABELS: Record<NoteDuration, string> = {
  '1': '全',
  '2': '二分',
  '4': '四分',
  '8': '八分',
  '16': '十六分',
  '32': '三十二分'
}

export interface ParsedTimeSignature {
  num: number
  den: number
  quartersPerMeasure: number
}

export interface BeamGroup {
  startIndex: number
  endIndex: number
  triplet: boolean
  maxBeams: number
}

export interface TripletSpan {
  startIndex: number
  endIndex: number
}

/**
 * 计算单个 Beat 占用的四分音符拍数。
 */
export function beatQuarterLength(beat: Beat): number {
  let q = DURATION_QUARTERS[beat.duration]
  if (beat.dotted) {
    q *= 1.5
  }
  if (beat.triplet) {
    q *= 2 / 3
  }
  return q
}

/**
 * 解析拍号字符串（如 "4/4"、"6/8"），自由拍号 "free" 返回 null。
 */
export function parseTimeSignature(ts: string): ParsedTimeSignature | null {
  if (ts === 'free') return null
  const match = /^([1-9]\d*)\/(1|2|4|8|16|32)$/.exec(ts.trim())
  if (!match) return null

  const num = Number(match[1])
  const den = Number(match[2])
  return {
    num,
    den,
    quartersPerMeasure: num * (4 / den)
  }
}

/**
 * 返回指定时值需要的符尾/符杠层数（八分=1，十六分=2，三十二分=3，其余=0）。
 */
export function beamCountForDuration(duration: NoteDuration): number {
  switch (duration) {
    case '8':
      return 1
    case '16':
      return 2
    case '32':
      return 3
    default:
      return 0
  }
}

/**
 * 计算一小节内需要用符杠（Beam）相连的音符分组。
 * - 非休止且可加符杠（8/16/32 分）的连续音符参与分组；
 * - 连续三连音按最多 3 个音符成组；
 * - 非三连音按拍边界分组（纯八分音符按二分拍边界，含十六/三十二分或附点按四分拍边界）。
 */
export function computeBeamGroups(beats: Beat[]): BeamGroup[] {
  const groups: BeamGroup[] = []
  let pos = 0

  let activeStart = -1
  let activeStartPos = 0
  let activeTriplet = false
  let activeMaxBeams = 0
  let activeAllPureEighth = true

  const flush = (endIndex: number): void => {
    if (activeStart === -1) return
    if (endIndex > activeStart) {
      groups.push({
        startIndex: activeStart,
        endIndex,
        triplet: activeTriplet,
        maxBeams: activeMaxBeams
      })
    }
    activeStart = -1
  }

  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i]
    const beams = beat.rest ? 0 : beamCountForDuration(beat.duration)
    const len = beatQuarterLength(beat)

    if (beams === 0) {
      flush(i - 1)
      pos += len
      continue
    }

    const isTriplet = beat.triplet === true
    const isPureEighth = beat.duration === '8' && !beat.dotted

    if (activeStart === -1) {
      activeStart = i
      activeStartPos = pos
      activeTriplet = isTriplet
      activeMaxBeams = beams
      activeAllPureEighth = isPureEighth
      pos += len
      continue
    }

    let canContinue = true
    if (activeTriplet !== isTriplet) {
      canContinue = false
    } else if (isTriplet) {
      if (i - activeStart >= 3) {
        canContinue = false
      }
    } else {
      const nextAllPureEighth = activeAllPureEighth && isPureEighth
      const boundary = nextAllPureEighth ? 2 : 1
      const startBucket = Math.floor((activeStartPos + 1e-6) / boundary)
      const curBucket = Math.floor((pos + 1e-6) / boundary)
      if (startBucket !== curBucket) {
        canContinue = false
      }
    }

    if (canContinue) {
      activeMaxBeams = Math.max(activeMaxBeams, beams)
      activeAllPureEighth = activeAllPureEighth && isPureEighth
    } else {
      flush(i - 1)
      activeStart = i
      activeStartPos = pos
      activeTriplet = isTriplet
      activeMaxBeams = beams
      activeAllPureEighth = isPureEighth
    }

    pos += len
  }

  flush(beats.length - 1)
  return groups
}

/**
 * 识别连续三连音区段（每 3 个一组），用于绘制 "3" 三连音括号。
 */
export function computeTripletSpans(beats: Beat[]): TripletSpan[] {
  const spans: TripletSpan[] = []
  let i = 0

  while (i < beats.length) {
    if (!beats[i].triplet) {
      i++
      continue
    }

    const start = i
    while (i < beats.length && beats[i].triplet && i - start < 3) {
      i++
    }
    const end = i - 1
    if (end > start) {
      spans.push({ startIndex: start, endIndex: end })
    }
  }

  return spans
}

/**
 * 生成可读的中文时值描述（用于悬浮提示）。
 */
export function formatBeatDurationLabel(beat: Beat): string {
  const base = DURATION_LABELS[beat.duration]
  const dotted = beat.dotted ? '附点' : ''
  const triplet = beat.triplet ? '三连音' : ''
  const kind = beat.rest ? '休止符' : triplet ? '' : '音符'
  return `${dotted}${base}${triplet}${kind}`
}
