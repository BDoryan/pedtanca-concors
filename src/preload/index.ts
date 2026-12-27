import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type PetanqueApi } from '../shared/api'

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const wrapped = (_event: IpcRendererEvent, payload: T): void => listener(payload)
  ipcRenderer.on(channel, wrapped)
  return () => {
    ipcRenderer.removeListener(channel, wrapped)
  }
}

const api: PetanqueApi = {
  platform: 'desktop',
  listContests: () => ipcRenderer.invoke(IPC.listContests),
  createContest: (name, configuration) => ipcRenderer.invoke(IPC.createContest, name, configuration),
  dispatch: (contestId, action) => ipcRenderer.invoke(IPC.dispatch, contestId, action),
  undo: (contestId) => ipcRenderer.invoke(IPC.undo, contestId),
  redo: (contestId) => ipcRenderer.invoke(IPC.redo, contestId),
  deleteContest: (contestId) => ipcRenderer.invoke(IPC.deleteContest, contestId),
  openPublicWindow: (contestId, kind) => ipcRenderer.invoke(IPC.openPublicWindow, contestId, kind),
  openPrintPreview: (contestId, kind) => ipcRenderer.invoke(IPC.openPrintPreview, contestId, kind),
  print: () => ipcRenderer.invoke(IPC.print),
  printToPdf: (defaultName) => ipcRenderer.invoke(IPC.printToPdf, defaultName),
  onContestChanged: (listener) => subscribe(IPC.contestChanged, listener),
  onContestDeleted: (listener) => subscribe(IPC.contestDeleted, listener),
  getUpdateStatus: () => ipcRenderer.invoke(IPC.updateStatus),
  checkForUpdates: () => ipcRenderer.invoke(IPC.checkForUpdates),
  installUpdate: () => ipcRenderer.invoke(IPC.installUpdate),
  reportBug: (context) => ipcRenderer.invoke(IPC.reportBug, context),
  openLink: (target) => ipcRenderer.invoke(IPC.openLink, target),
  onUpdateChanged: (listener) => subscribe(IPC.updateChanged, listener),
  getCloudStatus: () => ipcRenderer.invoke(IPC.cloudStatus),
  onCloudChanged: (listener) => subscribe(IPC.cloudChanged, listener),
  cloudSignIn: (email, password) => ipcRenderer.invoke(IPC.cloudSignIn, email, password),
  cloudSignOut: () => ipcRenderer.invoke(IPC.cloudSignOut),
  cloudSync: () => ipcRenderer.invoke(IPC.cloudSync),
  cloudFindSession: () => ipcRenderer.invoke(IPC.cloudFindSession),
  cloudUseSession: () => ipcRenderer.invoke(IPC.cloudUseSession),
  cloudKeep: (id, copy, version) => ipcRenderer.invoke(IPC.cloudKeep, id, copy, version),
  cloudAdopt: () => ipcRenderer.invoke(IPC.cloudAdopt),
  cloudShare: (id, names) => ipcRenderer.invoke(IPC.cloudShare, id, names)
}

contextBridge.exposeInMainWorld('pm', api)
