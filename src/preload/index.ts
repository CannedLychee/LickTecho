import { contextBridge, ipcRenderer } from 'electron'
import type { TechoFile } from '@core/schema'
import type { ThemeId } from '@core/theme'
import type { LickTechoApi, MenuAction } from './api'

const api: LickTechoApi = {
  getLibraryDir: () => ipcRenderer.invoke('licktecho:getLibraryDir'),
  chooseLibraryDir: () => ipcRenderer.invoke('licktecho:chooseLibraryDir'),
  listTechos: () => ipcRenderer.invoke('licktecho:listTechos'),
  loadTecho: (filePath: string) => ipcRenderer.invoke('licktecho:loadTecho', filePath),
  saveTecho: (filePath: string, techo: TechoFile) =>
    ipcRenderer.invoke('licktecho:saveTecho', filePath, techo),
  createTecho: (title: string) => ipcRenderer.invoke('licktecho:createTecho', title),
  duplicateTecho: (filePath: string) => ipcRenderer.invoke('licktecho:duplicateTecho', filePath),
  deleteTecho: (filePath: string) => ipcRenderer.invoke('licktecho:deleteTecho', filePath),
  revealInFinder: (filePath: string) => ipcRenderer.invoke('licktecho:revealInFinder', filePath),
  getTheme: () => ipcRenderer.invoke('licktecho:getTheme'),
  setTheme: (theme: ThemeId) => ipcRenderer.invoke('licktecho:setTheme', theme),
  onMenuAction: (callback: (action: MenuAction) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, action: MenuAction): void => {
      callback(action)
    }
    ipcRenderer.on('licktecho:menu-action', listener)
    return () => {
      ipcRenderer.removeListener('licktecho:menu-action', listener)
    }
  }
}

contextBridge.exposeInMainWorld('licktecho', api)
