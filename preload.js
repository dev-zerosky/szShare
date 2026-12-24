'use strict'

const {contextBridge, ipcRenderer, webUtils} = require('electron')

contextBridge.exposeInMainWorld('share', {
  mac: process.platform === 'darwin',
  info: () => ipcRenderer.invoke('info'),
  deviceName: value => ipcRenderer.invoke('deviceName', value),
  listFiles: offset => ipcRenderer.invoke('listFiles', offset),
  openPhone: mode => ipcRenderer.invoke('openPhone', mode),
  prepareLink: mode => ipcRenderer.invoke('prepareLink', mode),
  endLink: () => ipcRenderer.invoke('endLink'),
  retrySend: () => ipcRenderer.invoke('retrySend'),
  forgetSelection: () => ipcRenderer.invoke('forgetSelection'),
  copyLink: id => ipcRenderer.invoke('copyLink', id),
  closePhone: () => ipcRenderer.invoke('closePhone'),
  windowControl: action => ipcRenderer.invoke('windowControl', action),
  onMaximized: callback => ipcRenderer.on('maximized', (_, value) => callback(value)),
  licenses: index => ipcRenderer.invoke('licenses', index),
  toggleNearby: enabled => ipcRenderer.invoke('toggleNearby', enabled),
  invite: id => ipcRenderer.invoke('invite', id),
  withdraw: () => ipcRenderer.invoke('withdraw'),
  answer: (id, accept) => ipcRenderer.invoke('answer', id, accept),
  onNearby: callback => ipcRenderer.on('nearby', (_, state) => callback(state)),
  openKoFi: () => ipcRenderer.invoke('openKoFi'),
  language: choice => ipcRenderer.invoke('language', choice),
  choose: folder => ipcRenderer.invoke('choose', folder),
  drop: files => {
    const paths = files.map(file => webUtils.getPathForFile(file))
    if (paths.some(p => !p)) throw new Error('파일 경로를 읽지 못했습니다.')
    return ipcRenderer.invoke('send', paths)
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
