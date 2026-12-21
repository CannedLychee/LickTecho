import { describe, expect, it } from 'vitest'
import { DEFAULT_THEME_ID, THEMES, THEME_IDS, getThemeMeta, isValidThemeId } from '@core/theme'

describe('LickTecho Theme Palette Metadata', () => {
  it('uses warm light parchment theme as default', () => {
    expect(DEFAULT_THEME_ID).toBe('parchment')
    const meta = getThemeMeta(DEFAULT_THEME_ID)
    expect(meta.isDark).toBe(false)
    expect(meta.id).toBe('parchment')
  })

  it('defines metadata for every theme id and validates theme ids safely', () => {
    expect(THEMES.map((t) => t.id)).toEqual([...THEME_IDS])
    expect(isValidThemeId('parchment')).toBe(true)
    expect(isValidThemeId('nordic')).toBe(true)
    expect(isValidThemeId('sage')).toBe(true)
    expect(isValidThemeId('espresso')).toBe(true)
    expect(isValidThemeId('neon-cyberpunk')).toBe(false)
    expect(isValidThemeId(undefined)).toBe(false)
  })
})
