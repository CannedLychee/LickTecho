import { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme } from 'electron'
import { join } from 'path'
import type { TechoFile } from '@core/schema'
import { DEFAULT_THEME_ID, getThemeMeta, isValidThemeId, type ThemeId } from '@core/theme'
import type { MenuAction } from '../preload/api'
import { LibraryService } from './libraryService'
import { readSettings, writeSettings } from './settings'

const libraryService = new LibraryService()
let mainWindow: BrowserWindow | null = null

function sendMenuAction(action: MenuAction): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('licktecho:menu-action', action)
  }
}

function buildAppMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: 'about', label: '关于 LickTecho' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide', label: '隐藏 LickTecho' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '显示全部' },
        { type: 'separator' },
        { role: 'quit', label: '退出 LickTecho' }
      ]
    },
    {
      label: '文件',
      submenu: [
        {
          label: '新建 Techo',
          accelerator: 'CmdOrCtrl+N',
          click: () => sendMenuAction('new-techo')
        },
        {
          label: '保存',
          accelerator: 'CmdOrCtrl+S',
          click: () => sendMenuAction('save')
        },
        { type: 'separator' },
        {
          label: '切换乐句库目录...',
          accelerator: 'CmdOrCtrl+O',
          click: () => sendMenuAction('open-library')
        },
        { type: 'separator' },
        { role: 'close', label: '关闭窗口' }
      ]
    },
    {
      label: '编辑',
      submenu: [
        {
          label: '撤销',
          accelerator: 'CmdOrCtrl+Z',
          click: () => sendMenuAction('undo')
        },
        {
          label: '重做',
          accelerator: 'Shift+CmdOrCtrl+Z',
          click: () => sendMenuAction('redo')
        },
        { type: 'separator' },
        {
          label: '剪切',
          accelerator: 'CmdOrCtrl+X',
          click: () => {
            mainWindow?.webContents.cut()
            sendMenuAction('cut')
          }
        },
        {
          label: '复制',
          accelerator: 'CmdOrCtrl+C',
          click: () => {
            mainWindow?.webContents.copy()
            sendMenuAction('copy')
          }
        },
        {
          label: '粘贴',
          accelerator: 'CmdOrCtrl+V',
          click: () => {
            mainWindow?.webContents.paste()
            sendMenuAction('paste')
          }
        },
        {
          label: '全选',
          accelerator: 'CmdOrCtrl+A',
          click: () => sendMenuAction('select-all')
        }
      ]
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '重新加载' },
        { role: 'forceReload', label: '强制重新加载' },
        { role: 'toggleDevTools', label: '开发者工具' },
        { type: 'separator' },
        { role: 'resetZoom', label: '实际大小' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '切换全屏' }
      ]
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        { type: 'separator' },
        { role: 'front', label: '全部置于顶层' }
      ]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function registerIpcHandlers(): void {
  ipcMain.handle('licktecho:getLibraryDir', () => libraryService.getLibraryDir())

  ipcMain.handle('licktecho:chooseLibraryDir', async () => {
    const currentDir = await libraryService.getLibraryDir()
    const targetWindow = mainWindow ?? BrowserWindow.getFocusedWindow() ?? undefined
    const result = targetWindow
      ? await dialog.showOpenDialog(targetWindow, {
          title: '选择 LickTecho 乐句库存储目录',
          defaultPath: currentDir,
          properties: ['openDirectory', 'createDirectory']
        })
      : await dialog.showOpenDialog({
          title: '选择 LickTecho 乐句库存储目录',
          defaultPath: currentDir,
          properties: ['openDirectory', 'createDirectory']
        })

    if (result.canceled || result.filePaths.length === 0) {
      return null
    }

    const libraryDir = await libraryService.setLibraryDir(result.filePaths[0])
    const techos = await libraryService.listTechos()
    return { libraryDir, techos }
  })

  ipcMain.handle('licktecho:listTechos', () => libraryService.listTechos())
  ipcMain.handle('licktecho:loadTecho', (_e, filePath: string) =>
    libraryService.loadTecho(filePath)
  )
  ipcMain.handle('licktecho:saveTecho', (_e, filePath: string, techo: TechoFile) =>
    libraryService.saveTecho(filePath, techo)
  )
  ipcMain.handle('licktecho:createTecho', (_e, title: string) =>
    libraryService.createTecho(title)
  )
  ipcMain.handle('licktecho:duplicateTecho', (_e, filePath: string) =>
    libraryService.duplicateTecho(filePath)
  )
  ipcMain.handle('licktecho:deleteTecho', (_e, filePath: string) =>
    libraryService.deleteTecho(filePath)
  )
  ipcMain.handle('licktecho:revealInFinder', (_e, filePath: string) =>
    libraryService.revealInFinder(filePath)
  )

  ipcMain.handle('licktecho:getTheme', async () => {
    const settings = await readSettings()
    return settings.theme
  })

  ipcMain.handle('licktecho:setTheme', async (_e, theme: ThemeId) => {
    const validTheme = isValidThemeId(theme) ? theme : DEFAULT_THEME_ID
    const settings = await readSettings()
    await writeSettings({ ...settings, theme: validTheme })
    const meta = getThemeMeta(validTheme)
    nativeTheme.themeSource = meta.isDark ? 'dark' : 'light'
    mainWindow?.setBackgroundColor(meta.windowBg)
    return validTheme
  })
}

function createWindow(backgroundColor: string): void {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: 'LickTecho',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    backgroundColor,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  await libraryService.init()
  const settings = await readSettings()
  const themeMeta = getThemeMeta(settings.theme)
  nativeTheme.themeSource = themeMeta.isDark ? 'dark' : 'light'

  buildAppMenu()
  registerIpcHandlers()
  createWindow(themeMeta.windowBg)

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const latest = await readSettings()
      createWindow(getThemeMeta(latest.theme).windowBg)
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
