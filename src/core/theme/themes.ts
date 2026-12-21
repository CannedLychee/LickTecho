export const THEME_IDS = ['parchment', 'nordic', 'sage', 'espresso'] as const

export type ThemeId = (typeof THEME_IDS)[number]

export const DEFAULT_THEME_ID: ThemeId = 'parchment'

export interface ThemeMeta {
  id: ThemeId
  name: string
  subtitle: string
  isDark: boolean
  windowBg: string
  swatches: readonly [string, string, string]
}

export const THEMES: readonly ThemeMeta[] = [
  {
    id: 'parchment',
    name: '暖纸浅色',
    subtitle: '默认 · 暖白乐谱纸与胡桃指板',
    isDark: false,
    windowBg: '#FBF8F3',
    swatches: ['#FBF8F3', '#B4532A', '#4A372B']
  },
  {
    id: 'nordic',
    name: '素白极简',
    subtitle: '清爽浅灰与枫木指板',
    isDark: false,
    windowBg: '#F6F7F9',
    swatches: ['#F6F7F9', '#2563EB', '#EADDC8']
  },
  {
    id: 'sage',
    name: '青苔护眼',
    subtitle: '柔和灰绿与森林木调',
    isDark: false,
    windowBg: '#F4F6F1',
    swatches: ['#F4F6F1', '#3B6E4C', '#383F37']
  },
  {
    id: 'espresso',
    name: '深焙暗调',
    subtitle: '暖黑胡桃夜间工作室',
    isDark: true,
    windowBg: '#1A1715',
    swatches: ['#1A1715', '#D98A4E', '#2B211B']
  }
]

export function isValidThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value)
}

export function getThemeMeta(id: ThemeId): ThemeMeta {
  return THEMES.find((t) => t.id === id) ?? THEMES[0]
}
