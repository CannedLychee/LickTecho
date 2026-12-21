import { app } from 'electron'
import { mkdir, readFile, rename, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import { DEFAULT_THEME_ID, isValidThemeId, type ThemeId } from '@core/theme'

export interface AppSettings {
  libraryDir: string
  seeded: boolean
  seededJazzStandards: boolean
  theme: ThemeId
}

function getSettingsFilePath(): string {
  return join(app.getPath('userData'), 'settings.json')
}

function getLegacySettingsFilePath(): string {
  return join(dirname(app.getPath('userData')), 'fretlens', 'settings.json')
}

export function getDefaultLibraryDir(): string {
  return join(app.getPath('documents'), 'LickTecho')
}

export async function readSettings(): Promise<AppSettings> {
  const settingsPath = getSettingsFilePath()
  const fallback: AppSettings = {
    libraryDir: getDefaultLibraryDir(),
    seeded: false,
    seededJazzStandards: false,
    theme: DEFAULT_THEME_ID
  }

  const pathsToTry = [settingsPath, getLegacySettingsFilePath()]
  for (const candidatePath of pathsToTry) {
    try {
      const raw = await readFile(candidatePath, 'utf-8')
      const parsed = JSON.parse(raw) as Partial<AppSettings>
      return {
        libraryDir:
          typeof parsed.libraryDir === 'string' && parsed.libraryDir.trim().length > 0
            ? parsed.libraryDir
            : fallback.libraryDir,
        seeded: parsed.seeded === true,
        seededJazzStandards: parsed.seededJazzStandards === true,
        theme: isValidThemeId(parsed.theme) ? parsed.theme : fallback.theme
      }
    } catch {
      // try next path
    }
  }

  return fallback
}

export async function writeSettings(settings: AppSettings): Promise<void> {
  const settingsPath = getSettingsFilePath()
  await mkdir(dirname(settingsPath), { recursive: true })
  const tmpPath = `${settingsPath}.tmp`
  await writeFile(tmpPath, JSON.stringify(settings, null, 2) + '\n', 'utf-8')
  await rename(tmpPath, settingsPath)
}

export async function ensureLibraryDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true })
}
