'use strict'

const {contextBridge, ipcRenderer, webUtils} = require('electron')

contextBridge.exposeInMainWorld('share', {
  mac: process.platform === 'darwin',
  info: () => ipcRenderer.invoke('info'),
  checkUpdate: () => ipcRenderer.invoke('check-update'),
  applyUpdate: () => ipcRenderer.invoke('apply-update'),
  onUpdate: callback => {
    ipcRenderer.on('update-status', (_, state) => callback(state))
  },
  choose: (folder, internet) => ipcRenderer.invoke('choose', folder, internet),
  drop: (files, internet) => {
    const paths = files.map(file => webUtils.getPathForFile(file))
    if (paths.some(p => !p)) throw new Error('파일 경로를 읽지 못했습니다.')
    return ipcRenderer.invoke('send', paths, internet)
  },
  destination: () => ipcRenderer.invoke('destination'),
  open: () => ipcRenderer.invoke('open'),
  copy: code => ipcRenderer.invoke('copy', code),
  paste: () => ipcRenderer.invoke('paste'),
  receive: code => ipcRenderer.invoke('receive', code),
  cancel: () => ipcRenderer.invoke('cancel'),
  onStatus: callback => {
    ipcRenderer.on('status', (_, state) => callback(state))
  }
})
