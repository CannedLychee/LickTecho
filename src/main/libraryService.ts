import { shell } from 'electron'
import { access, mkdir, readdir, readFile, rename, writeFile } from 'fs/promises'
import { join, relative, resolve, basename } from 'path'
import { nanoid } from 'nanoid'
import {
  SUPPORTED_TECHO_EXTENSIONS,
  TECHO_FILE_EXTENSION,
  createJazzStandardTechos,
  createNewTecho,
  createSampleTecho,
  isSupportedTechoFile,
  parseTechoFile,
  serializeTechoFile,
  slugifyFilename,
  stripTechoExtension,
  type TechoFile
} from '@core/schema'
import type { TechoSummary } from '../preload/api'
import { ensureLibraryDir, readSettings, writeSettings } from './settings'

async function fileExists(targetPath: string): Promise<boolean> {
  try {
    await access(targetPath)
    return true
  } catch {
    return false
  }
}

async function anyVariantExists(libraryDir: string, stem: string): Promise<boolean> {
  for (const ext of SUPPORTED_TECHO_EXTENSIONS) {
    if (await fileExists(join(libraryDir, `${stem}${ext}`))) {
      return true
    }
  }
  return false
}

async function atomicWriteFile(filePath: string, content: string): Promise<void> {
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`
  await writeFile(tmpPath, content, 'utf-8')
  await rename(tmpPath, filePath)
}

function assertSafeTechoPath(libraryDir: string, filePath: string): string {
  const resolvedLib = resolve(libraryDir)
  const resolvedFile = resolve(filePath)
  const rel = relative(resolvedLib, resolvedFile)

  if (rel.startsWith('..') || rel === '' || rel.includes('..')) {
    throw new Error('拒绝访问工作目录之外的文件路径')
  }
  if (!isSupportedTechoFile(resolvedFile)) {
    throw new Error(`仅支持 ${SUPPORTED_TECHO_EXTENSIONS.join(' / ')} 格式的 Techo 文件`)
  }
  return resolvedFile
}

async function findUniqueFilePath(libraryDir: string, baseFileName: string): Promise<string> {
  const stem = stripTechoExtension(baseFileName)
  let candidate = join(libraryDir, `${stem}${TECHO_FILE_EXTENSION}`)
  let counter = 2

  while (await fileExists(candidate)) {
    candidate = join(libraryDir, `${stem}-${counter}${TECHO_FILE_EXTENSION}`)
    counter++
  }
  return candidate
}

export class LibraryService {
  private initialized = false
  private libraryDir = ''

  async init(): Promise<string> {
    if (this.initialized) return this.libraryDir

    const settings = await readSettings()
    this.libraryDir = settings.libraryDir
    await ensureLibraryDir(this.libraryDir)

    const entries = await readdir(this.libraryDir)
    const techoFiles = entries.filter((name) => isSupportedTechoFile(name))
    const nextSettings = { ...settings, libraryDir: this.libraryDir }
    let settingsChanged = false

    if (!nextSettings.seeded) {
      if (techoFiles.length === 0) {
        const sample = createSampleTecho()
        const samplePath = join(this.libraryDir, `a-minor-blues-licks${TECHO_FILE_EXTENSION}`)
        await atomicWriteFile(samplePath, serializeTechoFile(sample))
      }
      nextSettings.seeded = true
      settingsChanged = true
    }

    if (!nextSettings.seededJazzStandards) {
      for (const { fileName, techo } of createJazzStandardTechos()) {
        const stem = stripTechoExtension(fileName)
        if (!(await anyVariantExists(this.libraryDir, stem))) {
          const targetPath = join(this.libraryDir, fileName)
          await atomicWriteFile(targetPath, serializeTechoFile(techo))
        }
      }
      nextSettings.seededJazzStandards = true
      settingsChanged = true
    }

    if (settingsChanged) {
      await writeSettings(nextSettings)
    }

    this.initialized = true
    return this.libraryDir
  }

  async getLibraryDir(): Promise<string> {
    if (!this.initialized) {
      await this.init()
    }
    return this.libraryDir
  }

  async setLibraryDir(newDir: string): Promise<string> {
    await mkdir(newDir, { recursive: true })
    this.libraryDir = resolve(newDir)
    const settings = await readSettings()
    await writeSettings({ ...settings, libraryDir: this.libraryDir })
    this.initialized = true
    return this.libraryDir
  }

  async listTechos(): Promise<TechoSummary[]> {
    const dir = await this.getLibraryDir()
    const entries = await readdir(dir, { withFileTypes: true })
    const files = entries
      .filter((entry) => entry.isFile() && isSupportedTechoFile(entry.name))
      .map((entry) => entry.name)

    const summaries: TechoSummary[] = []

    for (const fileName of files) {
      const filePath = join(dir, fileName)
      try {
        const raw = await readFile(filePath, 'utf-8')
        const techo = parseTechoFile(raw)
        summaries.push({
          filePath,
          fileName,
          id: techo.id,
          title: techo.title,
          tags: techo.tags ?? [],
          lickCount: techo.licks.length,
          updatedAt: techo.updatedAt
        })
      } catch (err) {
        summaries.push({
          filePath,
          fileName,
          id: fileName,
          title: stripTechoExtension(fileName),
          tags: [],
          lickCount: 0,
          updatedAt: '',
          error: err instanceof Error ? err.message : '文件解析失败'
        })
      }
    }

    summaries.sort((a, b) => {
      if (!a.updatedAt && !b.updatedAt) return a.fileName.localeCompare(b.fileName)
      if (!a.updatedAt) return 1
      if (!b.updatedAt) return -1
      return b.updatedAt.localeCompare(a.updatedAt)
    })

    return summaries
  }

  async loadTecho(filePath: string): Promise<TechoFile> {
    const dir = await this.getLibraryDir()
    const safePath = assertSafeTechoPath(dir, filePath)
    const raw = await readFile(safePath, 'utf-8')
    return parseTechoFile(raw)
  }

  async saveTecho(filePath: string, techo: TechoFile): Promise<{ filePath: string; techo: TechoFile }> {
    const dir = await this.getLibraryDir()
    const safePath = assertSafeTechoPath(dir, filePath)
    const nextTecho: TechoFile = {
      ...techo,
      updatedAt: new Date().toISOString()
    }
    const serialized = serializeTechoFile(nextTecho)
    await atomicWriteFile(safePath, serialized)
    return { filePath: safePath, techo: parseTechoFile(serialized) }
  }

  async createTecho(title: string): Promise<{ filePath: string; techo: TechoFile }> {
    const dir = await this.getLibraryDir()
    const techo = createNewTecho(title)
    const fileName = slugifyFilename(techo.title, techo.id)
    const filePath = await findUniqueFilePath(dir, fileName)
    const serialized = serializeTechoFile(techo)
    await atomicWriteFile(filePath, serialized)
    return { filePath, techo: parseTechoFile(serialized) }
  }

  async duplicateTecho(filePath: string): Promise<{ filePath: string; techo: TechoFile }> {
    const dir = await this.getLibraryDir()
    const source = await this.loadTecho(filePath)
    const now = new Date().toISOString()
    const copy: TechoFile = {
      ...source,
      id: `techo_${nanoid(8)}`,
      title: `${source.title} 副本`,
      createdAt: now,
      updatedAt: now,
      licks: source.licks.map((lick) => ({
        ...lick,
        id: `lick_${nanoid(8)}`
      }))
    }

    const baseName = stripTechoExtension(basename(filePath))
    const targetPath = await findUniqueFilePath(dir, `${baseName}-copy${TECHO_FILE_EXTENSION}`)
    const serialized = serializeTechoFile(copy)
    await atomicWriteFile(targetPath, serialized)
    return { filePath: targetPath, techo: parseTechoFile(serialized) }
  }

  async deleteTecho(filePath: string): Promise<void> {
    const dir = await this.getLibraryDir()
    const safePath = assertSafeTechoPath(dir, filePath)
    await shell.trashItem(safePath)
  }

  async revealInFinder(filePath: string): Promise<void> {
    const dir = await this.getLibraryDir()
    const safePath = assertSafeTechoPath(dir, filePath)
    shell.showItemInFolder(safePath)
  }
}
