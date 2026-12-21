import type { TechoFile } from '@core/schema'
import type { ThemeId } from '@core/theme'

export type MenuAction =
  | 'new-techo'
  | 'save'
  | 'open-library'
  | 'undo'
  | 'redo'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'select-all'

export interface TechoSummary {
  filePath: string
  fileName: string
  id: string
  title: string
  tags: string[]
  lickCount: number
  updatedAt: string
  error?: string
}

export interface LickTechoApi {
  getLibraryDir: () => Promise<string>
  chooseLibraryDir: () => Promise<{ libraryDir: string; techos: TechoSummary[] } | null>
  listTechos: () => Promise<TechoSummary[]>
  loadTecho: (filePath: string) => Promise<TechoFile>
  saveTecho: (filePath: string, techo: TechoFile) => Promise<{ filePath: string; techo: TechoFile }>
  createTecho: (title: string) => Promise<{ filePath: string; techo: TechoFile }>
  duplicateTecho: (filePath: string) => Promise<{ filePath: string; techo: TechoFile }>
  deleteTecho: (filePath: string) => Promise<void>
  revealInFinder: (filePath: string) => Promise<void>
  getTheme: () => Promise<ThemeId>
  setTheme: (theme: ThemeId) => Promise<ThemeId>
  onMenuAction: (callback: (action: MenuAction) => void) => () => void
}

declare global {
  interface Window {
    licktecho: LickTechoApi
  }
}

export {}
